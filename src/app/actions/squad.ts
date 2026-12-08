"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { FormationKey, Position } from "@/lib/types";
import { calculateClauseRaiseCost, FORMATIONS } from "@/lib/rules";
import { formatEuros } from "@/lib/format";

async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export async function updateFormationAction(
  leagueId: string,
  formation: FormationKey
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };
  if (!FORMATIONS[formation]) return { ok: false, message: "Formación no válida." };

  const admin = createSupabaseAdminClient();
  const { data: settings } = await admin
    .from("league_settings")
    .select("max_same_club_in_lineup")
    .eq("league_id", leagueId)
    .single();

  const maxSameClub = settings?.max_same_club_in_lineup ?? 3;

  const { data: myRoster } = await admin
    .from("rosters")
    .select("id, player_id, is_lined_up, players(position, manual_position, market_value, manual_market_value, team_id)")
    .eq("league_id", leagueId)
    .eq("user_id", userId);

  if (!myRoster) return { ok: false, message: "Plantilla no encontrada." };

  const limits = FORMATIONS[formation];
  const byPos: Record<Position, typeof myRoster> = { GK: [], DEF: [], MID: [], FWD: [] };

  for (const r of myRoster) {
    const pl = Array.isArray(r.players) ? r.players[0] : r.players;
    const pos = ((pl?.manual_position ?? pl?.position) || "MID") as Position;
    byPos[pos].push(r);
  }

  const sortFn = (a: (typeof myRoster)[number], b: (typeof myRoster)[number]) => {
    if (a.is_lined_up !== b.is_lined_up) return a.is_lined_up ? -1 : 1;
    const pa = Array.isArray(a.players) ? a.players[0] : a.players;
    const pb = Array.isArray(b.players) ? b.players[0] : b.players;
    return (
      Number(pb?.manual_market_value ?? pb?.market_value ?? 0) -
      Number(pa?.manual_market_value ?? pa?.market_value ?? 0)
    );
  };

  (["GK", "DEF", "MID", "FWD"] as Position[]).forEach((pos) => byPos[pos].sort(sortFn));

  const selectedIds = new Set<string>();
  const clubCounts: Record<number, number> = {};

  const pickPos = (list: typeof myRoster, count: number) => {
    let picked = 0;
    for (const r of list) {
      if (picked >= count) break;
      const pl = Array.isArray(r.players) ? r.players[0] : r.players;
      const tid = pl?.team_id ?? 0;
      if (tid && (clubCounts[tid] ?? 0) >= maxSameClub) continue;
      selectedIds.add(r.id);
      if (tid) clubCounts[tid] = (clubCounts[tid] ?? 0) + 1;
      picked += 1;
    }
  };

  pickPos(byPos.GK, 1);
  pickPos(byPos.DEF, limits.DEF);
  pickPos(byPos.MID, limits.MID);
  pickPos(byPos.FWD, limits.FWD);

  for (const r of myRoster) {
    const shouldStart = selectedIds.has(r.id);
    if (r.is_lined_up !== shouldStart) {
      await admin.from("rosters").update({ is_lined_up: shouldStart }).eq("id", r.id);
    }
  }

  await admin
    .from("league_members")
    .update({ formation })
    .eq("league_id", leagueId)
    .eq("user_id", userId);

  return { ok: true, message: `Formación actualizada a ${formation}.` };
}

export async function toggleLineupPlayerAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const [{ data: member }, { data: settings }, { data: myRoster }] = await Promise.all([
    admin
      .from("league_members")
      .select("id, formation, captain_player_id, active_bench_player_id")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .single(),
    admin
      .from("league_settings")
      .select("max_same_club_in_lineup")
      .eq("league_id", leagueId)
      .single(),
    admin
      .from("rosters")
      .select("id, player_id, is_lined_up, players(short_name, position, manual_position, team_id)")
      .eq("league_id", leagueId)
      .eq("user_id", userId),
  ]);

  if (!member || !myRoster) return { ok: false, message: "No perteneces a esta liga." };

  const target = myRoster.find((r) => r.player_id === playerId);
  if (!target) return { ok: false, message: "Jugador no encontrado en tu plantilla." };

  const targetPl = Array.isArray(target.players) ? target.players[0] : target.players;
  const targetPos = ((targetPl?.manual_position ?? targetPl?.position) || "MID") as Position;
  const targetName = targetPl?.short_name ?? "Jugador";

  if (target.is_lined_up) {
    await admin.from("rosters").update({ is_lined_up: false }).eq("id", target.id);
    if (member.captain_player_id === playerId) {
      await admin.from("league_members").update({ captain_player_id: null }).eq("id", member.id);
    }
    return { ok: true, message: `${targetName} movido al banquillo.` };
  }

  const formation = (member.formation as FormationKey) in FORMATIONS ? (member.formation as FormationKey) : "4-3-3";
  const limits = FORMATIONS[formation];
  const maxForPos = targetPos === "GK" ? 1 : limits[targetPos];
  const starters = myRoster.filter((r) => r.is_lined_up);

  const samePosCount = starters.filter((r) => {
    const pl = Array.isArray(r.players) ? r.players[0] : r.players;
    return (pl?.manual_position ?? pl?.position) === targetPos;
  }).length;

  if (samePosCount >= maxForPos) {
    return {
      ok: false,
      message: `Tu formación ${formation} solo permite ${maxForPos} en esa línea. Quita un titular o cambia de formación.`,
    };
  }

  const maxSameClub = settings?.max_same_club_in_lineup ?? 3;
  const targetTeamId = targetPl?.team_id;
  if (targetTeamId) {
    const sameClubCount = starters.filter((r) => {
      const pl = Array.isArray(r.players) ? r.players[0] : r.players;
      return pl?.team_id === targetTeamId;
    }).length;
    if (sameClubCount >= maxSameClub) {
      return {
        ok: false,
        message: `Límite de liga: máximo ${maxSameClub} jugadores del mismo club real en el 11.`,
      };
    }
  }

  await admin.from("rosters").update({ is_lined_up: true }).eq("id", target.id);
  if (member.active_bench_player_id === playerId) {
    await admin.from("league_members").update({ active_bench_player_id: null }).eq("id", member.id);
  }
  return { ok: true, message: `${targetName} alineado en el once titular.` };
}

export async function setCaptainAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const { data: entry } = await admin
    .from("rosters")
    .select("id, is_lined_up")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .eq("player_id", playerId)
    .maybeSingle();

  if (!entry || !entry.is_lined_up) {
    return { ok: false, message: "El capitán debe estar en tu 11 titular." };
  }

  await admin
    .from("league_members")
    .update({ captain_player_id: playerId })
    .eq("league_id", leagueId)
    .eq("user_id", userId);

  return { ok: true, message: "Capitán actualizado." };
}

export async function setActiveBenchAction(
  leagueId: string,
  playerId: string | null
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  if (playerId) {
    const { data: entry } = await admin
      .from("rosters")
      .select("id, is_lined_up")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .eq("player_id", playerId)
      .maybeSingle();
    if (!entry || entry.is_lined_up) {
      return { ok: false, message: "El Suplente Activo debe estar en el banquillo." };
    }
  }

  await admin
    .from("league_members")
    .update({ active_bench_player_id: playerId })
    .eq("league_id", leagueId)
    .eq("user_id", userId);

  return { ok: true, message: playerId ? "Suplente Activo (80%) actualizado." : "Suplente Activo retirado." };
}

export async function raiseClauseAction(
  leagueId: string,
  targetType: "player" | "coach",
  targetId: string,
  increaseAmount: number
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };
  if (increaseAmount <= 0) return { ok: false, message: "Importe inválido." };

  const admin = createSupabaseAdminClient();
  const [{ data: settings }, { data: finance }] = await Promise.all([
    admin.from("league_settings").select("clause_raise_cost_ratio").eq("league_id", leagueId).single(),
    admin
      .from("league_member_finances")
      .select("member_id, budget")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .single(),
  ]);

  if (!finance) return { ok: false, message: "Finanzas no encontradas." };
  const ratio = Number(settings?.clause_raise_cost_ratio ?? 0.5);
  const cost = calculateClauseRaiseCost(increaseAmount, ratio);

  if (Number(finance.budget) < cost) {
    return { ok: false, message: `Saldo insuficiente. Necesitas ${formatEuros(cost)}.` };
  }

  if (targetType === "player") {
    const { data: roster } = await admin
      .from("rosters")
      .select("id")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .eq("player_id", targetId)
      .single();
    if (!roster) return { ok: false, message: "No eres propietario de este jugador." };

    const { data: secret } = await admin
      .from("roster_secrets")
      .select("secret_clause")
      .eq("roster_id", roster.id)
      .single();

    const nextClause = Number(secret?.secret_clause ?? 0) + increaseAmount;
    await admin
      .from("roster_secrets")
      .upsert({ roster_id: roster.id, user_id: userId, secret_clause: nextClause });
    await admin
      .from("league_member_finances")
      .update({ budget: Number(finance.budget) - cost })
      .eq("member_id", finance.member_id);

    return { ok: true, message: `Cláusula subida a ${formatEuros(nextClause)} por ${formatEuros(cost)}.` };
  } else {
    const { data: cRoster } = await admin
      .from("coach_rosters")
      .select("id")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .eq("coach_id", targetId)
      .single();
    if (!cRoster) return { ok: false, message: "No eres propietario de este entrenador." };

    const { data: secret } = await admin
      .from("coach_roster_secrets")
      .select("secret_clause")
      .eq("coach_roster_id", cRoster.id)
      .single();

    const nextClause = Number(secret?.secret_clause ?? 0) + increaseAmount;
    await admin
      .from("coach_roster_secrets")
      .upsert({ coach_roster_id: cRoster.id, user_id: userId, secret_clause: nextClause });
    await admin
      .from("league_member_finances")
      .update({ budget: Number(finance.budget) - cost })
      .eq("member_id", finance.member_id);

    return { ok: true, message: `Cláusula del entrenador subida a ${formatEuros(nextClause)}.` };
  }
}

export async function sellPlayerAction(
  leagueId: string,
  playerId: string
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const [{ data: roster }, { data: finance }, { data: league }] = await Promise.all([
    admin
      .from("rosters")
      .select("id, players(short_name, market_value, manual_market_value)")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .eq("player_id", playerId)
      .single(),
    admin
      .from("league_member_finances")
      .select("member_id, budget")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .single(),
    admin.from("leagues").select("current_round").eq("id", leagueId).single(),
  ]);

  if (!roster || !finance) return { ok: false, message: "Jugador no encontrado en tu plantilla." };

  const pl = Array.isArray(roster.players) ? roster.players[0] : roster.players;
  const salePrice = Number(pl?.manual_market_value ?? pl?.market_value ?? 500_000);

  await admin.from("rosters").delete().eq("id", roster.id);
  await admin
    .from("league_member_finances")
    .update({ budget: Number(finance.budget) + salePrice })
    .eq("member_id", finance.member_id);
  await admin
    .from("ownership_history")
    .update({ released_at_round: league?.current_round ?? 1 })
    .eq("league_id", leagueId)
    .eq("player_id", playerId)
    .is("released_at_round", null);

  return { ok: true, message: `${pl?.short_name ?? "Jugador"} vendido por ${formatEuros(salePrice)}.` };
}

export async function releaseCoachAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const [{ data: cRoster }, { data: finance }] = await Promise.all([
    admin
      .from("coach_rosters")
      .select("id, coaches(name, market_value, manual_market_value)")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("league_member_finances")
      .select("member_id, budget")
      .eq("league_id", leagueId)
      .eq("user_id", userId)
      .single(),
  ]);

  if (!cRoster || !finance) return { ok: false, message: "No tienes entrenador en propiedad." };
  const c = Array.isArray(cRoster.coaches) ? cRoster.coaches[0] : cRoster.coaches;
  const refund = Number(c?.manual_market_value ?? c?.market_value ?? 4_000_000);

  await admin.from("coach_rosters").delete().eq("id", cRoster.id);
  await admin
    .from("league_member_finances")
    .update({ budget: Number(finance.budget) + refund })
    .eq("member_id", finance.member_id);

  return { ok: true, message: `${c?.name ?? "Entrenador"} liberado (+${formatEuros(refund)}).` };
}
