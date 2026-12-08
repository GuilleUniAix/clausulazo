"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateInitialClause,
  calculatePlayoffStructure,
  getDraftPickerForPick,
  getFranchiseSlotsForSeed,
  getPlayoffLocksForSeed,
} from "@/lib/rules";
import { Position } from "@/lib/types";

const DRAFT_TARGET_SQUAD_SIZE = 11;
const TURN_DURATION_MS = 60_000;

async function getAuthContext(leagueId: string) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createSupabaseAdminClient();
  const { data: member } = await admin
    .from("league_members")
    .select("id, user_id, is_admin, playoff_locks_remaining")
    .eq("league_id", leagueId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member) return null;
  return { userId: user.id, member, admin };
}

function findNextPendingPickIndex(
  seeding: string[],
  startIndex: number,
  rosterCountByUser: Map<string, number>,
  targetSize: number
): number | null {
  const maxSteps = seeding.length * (targetSize + 4);
  for (let i = startIndex; i < startIndex + maxSteps; i += 1) {
    const { userId } = getDraftPickerForPick(seeding, i);
    if ((rosterCountByUser.get(userId) ?? 0) < targetSize) {
      return i;
    }
  }
  return null;
}

/**
 * Lanza el cuadro real de Eliminatorias a Ida y Vuelta al finalizar el Draft.
 */
async function launchPlayoffBracketInDb(
  leagueId: string,
  seeding: string[],
  byes: string[],
  playoffsEnabled: boolean
) {
  const admin = createSupabaseAdminClient();
  const structure = calculatePlayoffStructure(seeding.length, playoffsEnabled);
  const firstStage = structure.firstStage;
  const activeContenders = seeding.filter((uid) => !byes.includes(uid));

  const { data: league } = await admin
    .from("leagues")
    .select("current_round")
    .eq("id", leagueId)
    .single();
  const baseRound = Math.max(league?.current_round ?? 1, structure.startRound);

  // Crear jornadas de Ida y Vuelta para la primera eliminatoria
  const { data: leg1Md } = await admin
    .from("matchdays")
    .upsert(
      {
        league_id: leagueId,
        round_number: baseRound,
        start_time: new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString(),
        status: "upcoming",
        is_playoff: true,
      },
      { onConflict: "league_id,round_number" }
    )
    .select("id")
    .single();

  const { data: leg2Md } = await admin
    .from("matchdays")
    .upsert(
      {
        league_id: leagueId,
        round_number: Math.min(38, baseRound + 1),
        start_time: new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString(),
        status: "upcoming",
        is_playoff: true,
      },
      { onConflict: "league_id,round_number" }
    )
    .select("id")
    .single();

  const fixturesToInsert: Array<Record<string, unknown>> = [];
  const half = Math.floor(activeContenders.length / 2);

  for (let i = 0; i < half; i += 1) {
    const home = activeContenders[i];
    const away = activeContenders[activeContenders.length - 1 - i];
    const tieId = `${firstStage}_${i + 1}`;
    if (leg1Md) {
      fixturesToInsert.push({
        league_id: leagueId,
        matchday_id: leg1Md.id,
        round_number: baseRound,
        home_user_id: home,
        away_user_id: away,
        stage: firstStage,
        leg: 1,
        tie_id: tieId,
      });
    }
    if (leg2Md && baseRound < 38) {
      fixturesToInsert.push({
        league_id: leagueId,
        matchday_id: leg2Md.id,
        round_number: baseRound + 1,
        home_user_id: away,
        away_user_id: home,
        stage: firstStage,
        leg: 2,
        tie_id: tieId,
      });
    }
  }

  if (fixturesToInsert.length > 0) {
    await admin.from("h2h_fixtures").insert(fixturesToInsert);
  }

  await admin
    .from("leagues")
    .update({ current_round: baseRound })
    .eq("id", leagueId);

  await admin
    .from("draft_state")
    .update({
      stage: firstStage,
      current_leg: 1,
      turn_expires_at: null,
    })
    .eq("league_id", leagueId);

  await admin.from("activity_events").insert({
    league_id: leagueId,
    event_type: "playoffs",
    title: "¡Draft completado! Arrancan los Playoffs",
    description: `Eliminatorias a Ida y Vuelta generadas (${fixturesToInsert.length / 2} cruce(s)). Plantillas blindadas contra clausulazos durante la 1ª eliminatoria.`,
  });
}

/**
 * Inicia la fase de Playoffs (Franquicias) — solo Admin.
 */
export async function startPlayoffsAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };
  if (!ctx.member.is_admin) {
    return { ok: false, message: "Solo el creador de la liga puede iniciar los Playoffs." };
  }

  const { admin } = ctx;
  const [{ data: settingsRow }, { data: members }, { data: fixtures }] = await Promise.all([
    admin.from("league_settings").select("playoffs_enabled").eq("league_id", leagueId).maybeSingle(),
    admin.from("league_members").select("id, user_id").eq("league_id", leagueId),
    admin.from("h2h_fixtures").select("home_user_id, away_user_id, home_score, away_score").eq("league_id", leagueId),
  ]);

  const playoffsEnabled = Boolean(settingsRow?.playoffs_enabled ?? true);
  if (!playoffsEnabled) {
    return { ok: false, message: "Los Playoffs están desactivados en la configuración de esta liga." };
  }

  const memberList = members ?? [];
  if (memberList.length < 2) {
    return { ok: false, message: "Se necesitan al menos 2 mánagers para iniciar Playoffs." };
  }

  // Calcular clasificación actual para el Seeding
  const stats = new Map<string, { pts: number; fantasy: number }>();
  for (const m of memberList) {
    stats.set(m.user_id, { pts: 0, fantasy: 0 });
  }
  for (const f of fixtures ?? []) {
    if (f.home_score === null || f.away_score === null) continue;
    const hs = Number(f.home_score);
    const as = Number(f.away_score);
    const h = stats.get(f.home_user_id);
    const a = stats.get(f.away_user_id);
    if (h) {
      h.fantasy += hs;
      h.pts += hs > as ? 3 : hs === as ? 1 : 0;
    }
    if (a) {
      a.fantasy += as;
      a.pts += as > hs ? 3 : as === hs ? 1 : 0;
    }
  }

  const seeding = [...memberList]
    .sort((a, b) => {
      const sa = stats.get(a.user_id) ?? { pts: 0, fantasy: 0 };
      const sb = stats.get(b.user_id) ?? { pts: 0, fantasy: 0 };
      if (sb.pts !== sa.pts) return sb.pts - sa.pts;
      return sb.fantasy - sa.fantasy;
    })
    .map((m) => m.user_id);

  const structure = calculatePlayoffStructure(seeding.length, true);
  const byes = seeding.slice(0, structure.byesCount);

  // Asignar candados de inmunidad según posición en fase regular
  for (let idx = 0; idx < seeding.length; idx += 1) {
    await admin
      .from("league_members")
      .update({ playoff_locks_remaining: getPlayoffLocksForSeed(idx) })
      .eq("league_id", leagueId)
      .eq("user_id", seeding[idx]);
  }

  const initialSelections: Record<string, string[]> = {};
  const initialConfirmed: Record<string, boolean> = {};
  for (let idx = 0; idx < seeding.length; idx += 1) {
    initialSelections[seeding[idx]] = [];
    initialConfirmed[seeding[idx]] = getFranchiseSlotsForSeed(idx) === 0;
  }

  const { error } = await admin.from("draft_state").upsert(
    {
      league_id: leagueId,
      stage: "franchise",
      seeding,
      byes,
      current_leg: 1,
      current_round: 1,
      current_pick_index: 0,
      turn_expires_at: null,
      champion_user_id: null,
      franchise_selections: initialSelections,
      franchise_confirmed: initialConfirmed,
    },
    { onConflict: "league_id" }
  );

  if (error) {
    return {
      ok: false,
      message: `Error iniciando Playoffs (asegúrate de ejecutar 0002_playoffs_realtime.sql en Supabase): ${error.message}`,
    };
  }

  await admin.from("draft_picks").delete().eq("league_id", leagueId);

  await admin.from("activity_events").insert({
    league_id: leagueId,
    event_type: "playoffs",
    title: "Fase de Playoffs iniciada — Selección de Franquicias",
    description: `Seeding definido para ${seeding.length} mánagers (${byes.length} Bye(s)). 1º–2º blindan 2 jugadores, 3º–4º blindan 1 jugador antes del Draft.`,
  });

  return { ok: true, message: "Playoffs iniciados: selecciona tus Jugadores Franquicia." };
}

export async function toggleFranchisePlayerAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };

  const { admin, userId } = ctx;
  const { data: draft } = await admin
    .from("draft_state")
    .select("stage, seeding, franchise_selections")
    .eq("league_id", leagueId)
    .single();

  if (!draft || draft.stage !== "franchise") {
    return { ok: false, message: "La selección de franquicias no está activa." };
  }

  const seeding = (draft.seeding as string[]) ?? [];
  const seedIdx = seeding.indexOf(userId);
  const maxSlots = getFranchiseSlotsForSeed(seedIdx);
  if (maxSlots <= 0) {
    return { ok: false, message: "Tu posición en fase regular no dispone de plazas franquicia." };
  }

  const { data: owns } = await admin
    .from("rosters")
    .select("id")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .eq("player_id", playerId)
    .maybeSingle();

  if (!owns) return { ok: false, message: "Ese jugador no pertenece a tu plantilla." };

  const selections = { ...((draft.franchise_selections as Record<string, string[]>) ?? {}) };
  const current = selections[userId] ?? [];
  const exists = current.includes(playerId);

  if (!exists && current.length >= maxSlots) {
    return {
      ok: false,
      message: `Solo puedes blindar ${maxSlots} jugador(es) franquicia en tu posición.`,
    };
  }

  selections[userId] = exists ? current.filter((id) => id !== playerId) : [...current, playerId];

  await admin
    .from("draft_state")
    .update({ franchise_selections: selections })
    .eq("league_id", leagueId);

  return {
    ok: true,
    message: exists ? "Jugador retirado de tus franquicias." : "Jugador marcado como Franquicia.",
  };
}

export async function confirmFranchiseSelectionAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };

  const { admin, userId } = ctx;
  const { data: draft } = await admin
    .from("draft_state")
    .select("stage, franchise_confirmed")
    .eq("league_id", leagueId)
    .single();

  if (!draft || draft.stage !== "franchise") {
    return { ok: false, message: "No estamos en fase de Franquicias." };
  }

  const confirmed = { ...((draft.franchise_confirmed as Record<string, boolean>) ?? {}) };
  confirmed[userId] = true;

  await admin
    .from("draft_state")
    .update({ franchise_confirmed: confirmed })
    .eq("league_id", leagueId);

  return { ok: true, message: "Selección de franquicias confirmada." };
}

export async function startDraftPhaseAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };
  if (!ctx.member.is_admin) {
    return { ok: false, message: "Solo el administrador puede abrir la Sala de Draft." };
  }

  const { admin } = ctx;
  const { data: draft } = await admin
    .from("draft_state")
    .select("stage, seeding, franchise_selections")
    .eq("league_id", leagueId)
    .single();

  if (!draft || draft.stage !== "franchise") {
    return { ok: false, message: "La liga debe estar en fase de Franquicias." };
  }

  const selections = (draft.franchise_selections as Record<string, string[]>) ?? {};
  const keepSet = new Set<string>();
  Object.values(selections).forEach((ids) => ids.forEach((id) => keepSet.add(id)));

  // Liberar al pool del Draft todos los jugadores NO franquicia
  const { data: allRosters } = await admin
    .from("rosters")
    .select("id, player_id")
    .eq("league_id", leagueId);

  const toDeleteIds = (allRosters ?? [])
    .filter((r) => !keepSet.has(r.player_id))
    .map((r) => r.id);

  if (toDeleteIds.length > 0) {
    await admin.from("rosters").delete().in("id", toDeleteIds);
  }

  const expiresAt = new Date(Date.now() + TURN_DURATION_MS).toISOString();

  await admin
    .from("draft_state")
    .update({
      stage: "draft",
      current_round: 1,
      current_pick_index: 0,
      turn_expires_at: expiresAt,
    })
    .eq("league_id", leagueId);

  await admin.from("activity_events").insert({
    league_id: leagueId,
    event_type: "playoffs",
    title: "¡Sala de Draft en directo abierta!",
    description:
      "Turnos de 60 segundos (Rondas 1–2 orden lineal, Ronda 3+ orden serpiente) con auto-pick automático.",
  });

  return { ok: true, message: "Sala de Draft abierta con turnos en tiempo real de 60s." };
}

async function executePickInDb(
  leagueId: string,
  playerId: string,
  isAutoPick: boolean,
  actingUserId: string,
  actingIsAdmin: boolean
): Promise<{ ok: boolean; message: string }> {
  const admin = createSupabaseAdminClient();
  const [{ data: draft }, { data: rosters }, { data: existingPicks }, { data: settingsRow }] =
    await Promise.all([
      admin.from("draft_state").select("*").eq("league_id", leagueId).single(),
      admin.from("rosters").select("user_id, player_id").eq("league_id", leagueId),
      admin
        .from("draft_picks")
        .select("pick_number")
        .eq("league_id", leagueId)
        .order("pick_number", { ascending: false })
        .limit(1),
      admin.from("league_settings").select("playoffs_enabled").eq("league_id", leagueId).maybeSingle(),
    ]);

  if (!draft || draft.stage !== "draft") {
    return { ok: false, message: "El Draft no está activo." };
  }

  const seeding = (draft.seeding as string[]) ?? [];
  const countByUser = new Map<string, number>();
  const ownedPlayers = new Set<string>();
  for (const r of rosters ?? []) {
    countByUser.set(r.user_id, (countByUser.get(r.user_id) ?? 0) + 1);
    ownedPlayers.add(r.player_id);
  }

  const nextIdx = findNextPendingPickIndex(
    seeding,
    draft.current_pick_index,
    countByUser,
    DRAFT_TARGET_SQUAD_SIZE
  );
  if (nextIdx === null) {
    await launchPlayoffBracketInDb(
      leagueId,
      seeding,
      (draft.byes as string[]) ?? [],
      Boolean(settingsRow?.playoffs_enabled ?? true)
    );
    return { ok: true, message: "Draft finalizado. Eliminatorias lanzadas." };
  }

  const { round, userId: pickerId } = getDraftPickerForPick(seeding, nextIdx);
  const turnExpired =
    draft.turn_expires_at && new Date(draft.turn_expires_at).getTime() <= Date.now();

  if (!isAutoPick && pickerId !== actingUserId && !actingIsAdmin) {
    return { ok: false, message: "No es tu turno en el Draft." };
  }
  if (isAutoPick && !turnExpired && !actingIsAdmin && pickerId !== actingUserId) {
    return { ok: false, message: "El temporizador del turno aún no ha expirado." };
  }

  if (ownedPlayers.has(playerId)) {
    return { ok: false, message: "Este jugador ya fue elegido." };
  }

  const { data: player } = await admin
    .from("players")
    .select("id, short_name, market_value, manual_market_value")
    .eq("id", playerId)
    .single();
  if (!player) return { ok: false, message: "Jugador no encontrado." };

  const marketVal = Number(player.manual_market_value ?? player.market_value ?? 1_000_000);
  const { data: insertedRoster, error: rErr } = await admin
    .from("rosters")
    .insert({
      league_id: leagueId,
      user_id: pickerId,
      player_id: player.id,
      is_lined_up: false,
      clause_locked_until: null,
      is_playoff_protected: false,
    })
    .select("id")
    .single();

  if (rErr || !insertedRoster) {
    return { ok: false, message: rErr?.message ?? "No se pudo registrar el pick." };
  }

  await admin.from("roster_secrets").insert({
    roster_id: insertedRoster.id,
    user_id: pickerId,
    secret_clause: calculateInitialClause(marketVal, marketVal),
  });

  const nextPickNumber = (existingPicks?.[0]?.pick_number ?? 0) + 1;
  await admin.from("draft_picks").insert({
    league_id: leagueId,
    pick_number: nextPickNumber,
    round_number: round,
    user_id: pickerId,
    player_id: player.id,
    is_auto_pick: isAutoPick,
  });

  countByUser.set(pickerId, (countByUser.get(pickerId) ?? 0) + 1);
  const followingIdx = findNextPendingPickIndex(
    seeding,
    nextIdx + 1,
    countByUser,
    DRAFT_TARGET_SQUAD_SIZE
  );

  if (followingIdx === null) {
    await launchPlayoffBracketInDb(
      leagueId,
      seeding,
      (draft.byes as string[]) ?? [],
      Boolean(settingsRow?.playoffs_enabled ?? true)
    );
    return { ok: true, message: `${player.short_name} elegido. ¡Draft completado!` };
  }

  const nextTurn = getDraftPickerForPick(seeding, followingIdx);
  await admin
    .from("draft_state")
    .update({
      current_pick_index: followingIdx,
      current_round: nextTurn.round,
      turn_expires_at: new Date(Date.now() + TURN_DURATION_MS).toISOString(),
    })
    .eq("league_id", leagueId);

  return {
    ok: true,
    message: isAutoPick
      ? `Auto-pick: ${player.short_name} asignado.`
      : `${player.short_name} elegido en el Draft.`,
  };
}

export async function makeDraftPickAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };
  return executePickInDb(leagueId, playerId, false, ctx.userId, ctx.member.is_admin);
}

export async function autoPickCurrentTurnAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };

  const { admin } = ctx;
  const [{ data: draft }, { data: rosters }, { data: players }] = await Promise.all([
    admin.from("draft_state").select("*").eq("league_id", leagueId).single(),
    admin.from("rosters").select("user_id, player_id").eq("league_id", leagueId),
    admin
      .from("players")
      .select("id, position, manual_position, market_value, manual_market_value")
      .order("market_value", { ascending: false })
      .limit(300),
  ]);

  if (!draft || draft.stage !== "draft") return { ok: false, message: "El Draft no está activo." };

  const seeding = (draft.seeding as string[]) ?? [];
  const countByUser = new Map<string, number>();
  const owned = new Set<string>();
  for (const r of rosters ?? []) {
    countByUser.set(r.user_id, (countByUser.get(r.user_id) ?? 0) + 1);
    owned.add(r.player_id);
  }

  const nextIdx = findNextPendingPickIndex(
    seeding,
    draft.current_pick_index,
    countByUser,
    DRAFT_TARGET_SQUAD_SIZE
  );
  if (nextIdx === null) return { ok: false, message: "El Draft ya finalizó." };

  const { userId: pickerId } = getDraftPickerForPick(seeding, nextIdx);
  const posByPlayer = new Map(
    (players ?? []).map((p) => [p.id, (p.manual_position ?? p.position) as Position])
  );
  const myCounts: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  (rosters ?? [])
    .filter((r) => r.user_id === pickerId)
    .forEach((r) => {
      const pos = posByPlayer.get(r.player_id);
      if (pos) myCounts[pos] += 1;
    });

  const target: Record<Position, number> = { GK: 1, DEF: 4, MID: 3, FWD: 3 };
  const needed = (["GK", "DEF", "MID", "FWD"] as Position[]).filter(
    (pos) => myCounts[pos] < target[pos]
  );

  const available = (players ?? []).filter((p) => !owned.has(p.id));
  const chosen =
    available.find((p) => needed.includes((p.manual_position ?? p.position) as Position)) ??
    available[0];

  if (!chosen) return { ok: false, message: "No quedan jugadores disponibles." };
  return executePickInDb(leagueId, chosen.id, true, ctx.userId, ctx.member.is_admin);
}

export async function togglePlayoffLockAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const ctx = await getAuthContext(leagueId);
  if (!ctx) return { ok: false, message: "Sesión no iniciada." };

  const { admin, userId, member } = ctx;
  if (Number(member.playoff_locks_remaining ?? 0) <= 0) {
    return { ok: false, message: "No te quedan candados de inmunidad de Playoffs." };
  }

  const { data: entry } = await admin
    .from("rosters")
    .select("id, is_playoff_protected, players(short_name)")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .eq("player_id", playerId)
    .single();

  if (!entry) return { ok: false, message: "Jugador no encontrado en tu plantilla." };
  if (entry.is_playoff_protected) {
    return { ok: false, message: "Este jugador ya tiene un candado de inmunidad activo." };
  }

  await admin.from("rosters").update({ is_playoff_protected: true }).eq("id", entry.id);
  await admin
    .from("league_members")
    .update({ playoff_locks_remaining: Number(member.playoff_locks_remaining) - 1 })
    .eq("id", member.id);

  const pl = Array.isArray(entry.players) ? entry.players[0] : entry.players;
  await admin.from("activity_events").insert({
    league_id: leagueId,
    event_type: "playoffs",
    title: "Candado de Playoffs activado",
    description: `${pl?.short_name ?? "Jugador"} blindado con un Candado de Inmunidad.`,
  });

  return { ok: true, message: `Candado de inmunidad aplicado a ${pl?.short_name ?? "jugador"}.` };
}
