"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { LeagueSettings } from "@/lib/types";
import { calculateInitialClause } from "@/lib/rules";

export interface RealLeagueSummary {
  id: string;
  name: string;
  inviteCode: string;
  currentRound: number;
  teamName: string;
  isAdmin: boolean;
  memberCount: number;
}

export interface AuthSessionSummary {
  authenticated: boolean;
  userId: string | null;
  email: string | null;
  username: string | null;
  leagues: RealLeagueSummary[];
}

async function assignBalancedInitialSquad(
  leagueId: string,
  userId: string,
  memberId: string,
  initialBudgetTotal: number,
  currentRound: number
) {
  const admin = createSupabaseAdminClient();

  const { data: existingRosters } = await admin
    .from("rosters")
    .select("player_id")
    .eq("league_id", leagueId);
  const takenIds = new Set((existingRosters ?? []).map((r) => r.player_id));

  const { data: allPlayers } = await admin
    .from("players")
    .select("id, position, manual_position, market_value, manual_market_value")
    .order("market_value", { ascending: true });

  const free = (allPlayers ?? [])
    .filter((p) => !takenIds.has(p.id))
    .map((p) => ({
      id: p.id,
      pos: (p.manual_position ?? p.position) as "GK" | "DEF" | "MID" | "FWD",
      value: Number(p.manual_market_value ?? p.market_value ?? 1_000_000),
    }));

  const targets: { pos: "GK" | "DEF" | "MID" | "FWD"; count: number; starters: number }[] = [
    { pos: "GK", count: 1, starters: 1 },
    { pos: "DEF", count: 4, starters: 4 },
    { pos: "MID", count: 4, starters: 3 },
    { pos: "FWD", count: 3, starters: 3 },
  ];

  // Objetivo aleatorio de valor de plantilla entre 25 M€ y 35 M€ (adaptado si el presupuesto total es menor)
  const minTarget = Math.min(25_000_000, Math.round(initialBudgetTotal * 0.55));
  const maxTarget = Math.min(35_000_000, Math.round(initialBudgetTotal * 0.8));
  const targetSquadValue =
    Math.round((minTarget + Math.random() * Math.max(0, maxTarget - minTarget)) / 100_000) * 100_000;

  const chosen: { id: string; value: number; isLinedUp: boolean }[] = [];
  let spent = 0;

  for (const t of targets) {
    const posPool = free
      .filter((p) => p.pos === t.pos && p.value >= 1_000_000)
      .sort(() => Math.random() - 0.5);
    const fallbackPool = free
      .filter((p) => p.pos === t.pos)
      .sort(() => Math.random() - 0.5);

    for (let i = 0; i < t.count; i++) {
      const remainingSlots = 12 - chosen.length;
      const desiredLeft = Math.max(remainingSlots * 750_000, targetSquadValue - spent);
      const idealSlotValue = desiredLeft / remainingSlots;
      const maxAllowed = Math.max(
        1_500_000,
        Math.min(initialBudgetTotal - spent, maxTarget - spent - Math.max(0, remainingSlots - 1) * 750_000)
      );

      const available = posPool.filter((p) => !chosen.some((c) => c.id === p.id) && p.value <= maxAllowed);
      let pick: (typeof free)[number] | undefined;

      if (available.length > 0) {
        // Elegir aleatoriamente entre los 6 candidatos más cercanos al valor objetivo del hueco
        const nearIdeal = [...available]
          .sort((a, b) => Math.abs(a.value - idealSlotValue) - Math.abs(b.value - idealSlotValue))
          .slice(0, 6);
        pick = nearIdeal[Math.floor(Math.random() * nearIdeal.length)];
      } else {
        pick = fallbackPool.find((p) => !chosen.some((c) => c.id === p.id));
      }

      if (!pick) break;
      chosen.push({ id: pick.id, value: pick.value, isLinedUp: i < t.starters });
      spent += pick.value;
    }
  }

  for (const item of chosen) {
    const { data: inserted } = await admin
      .from("rosters")
      .insert({
        league_id: leagueId,
        user_id: userId,
        player_id: item.id,
        is_lined_up: item.isLinedUp,
      })
      .select("id")
      .single();

    if (inserted?.id) {
      await admin.from("roster_secrets").insert({
        roster_id: inserted.id,
        user_id: userId,
        secret_clause: calculateInitialClause(item.value, item.value),
      });
      await admin.from("ownership_history").insert({
        league_id: leagueId,
        target_type: "player",
        player_id: item.id,
        user_id: userId,
        acquired_at_round: currentRound,
        price: item.value,
        method: "initial",
      });
    }
  }

  const cashBudget = Math.max(0, initialBudgetTotal - spent);
  await admin.from("league_member_finances").upsert({
    member_id: memberId,
    league_id: leagueId,
    user_id: userId,
    budget: cashBudget,
  });
}

export async function getAuthSessionSummary(): Promise<AuthSessionSummary> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { authenticated: false, userId: null, email: null, username: null, leagues: [] };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { authenticated: false, userId: null, email: null, username: null, leagues: [] };
    }

    const admin = createSupabaseAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .single();

    const { data: memberships } = await admin
      .from("league_members")
      .select("league_id, team_name, is_admin, leagues(id, name, invite_code, current_round)")
      .eq("user_id", user.id);

    const leagues: RealLeagueSummary[] = [];
    for (const m of memberships ?? []) {
      const lg = Array.isArray(m.leagues) ? m.leagues[0] : m.leagues;
      if (!lg) continue;
      const { count } = await admin
        .from("league_members")
        .select("id", { count: "exact", head: true })
        .eq("league_id", lg.id);
      leagues.push({
        id: lg.id,
        name: lg.name,
        inviteCode: lg.invite_code,
        currentRound: lg.current_round,
        teamName: m.team_name,
        isAdmin: m.is_admin,
        memberCount: count ?? 1,
      });
    }

    return {
      authenticated: true,
      userId: user.id,
      email: user.email ?? null,
      username: profile?.username ?? user.email?.split("@")[0] ?? "Mánager",
      leagues,
    };
  } catch {
    return { authenticated: false, userId: null, email: null, username: null, leagues: [] };
  }
}

export async function createRealLeagueAction(input: {
  name: string;
  teamName: string;
  startRound: number;
  settings: LeagueSettings;
}): Promise<{ ok: boolean; message: string; inviteCode?: string; leagueId?: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { ok: false, message: "Debes iniciar sesión en /login para crear una liga real en Supabase." };
    }

    const admin = createSupabaseAdminClient();
    const inviteCode = `CLZ-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data: league, error: lErr } = await admin
      .from("leagues")
      .insert({
        name: input.name.trim(),
        invite_code: inviteCode,
        creator_id: user.id,
        created_at_round: input.startRound,
        current_round: input.startRound,
      })
      .select("id")
      .single();

    if (lErr || !league) {
      return { ok: false, message: lErr?.message ?? "No se pudo crear la liga." };
    }

    const s = input.settings;
    await admin.from("league_settings").insert({
      league_id: league.id,
      clause_commission_rate: s.clauseCommissionRate,
      seller_compensation_rate: s.sellerCompensationRate,
      clause_raise_cost_ratio: s.clauseRaiseCostRatio,
      clause_lock_days: s.clauseLockDays,
      initial_budget_total: s.initialBudgetTotal,
      min_squad_size: s.minSquadSize,
      market_daily_players_count: s.marketDailyPlayersCount ?? 10,
      market_refreshes_per_day: s.marketRefreshesPerDay ?? 1,
      max_same_club_in_lineup: s.maxSameClubInLineup,
      prize_per_point: s.prizePerPoint,
      prize_h2h_win: s.prizeH2HWin,
      captain_mult_gk: s.captainMultipliers.GK,
      captain_mult_def: s.captainMultipliers.DEF,
      captain_mult_mid: s.captainMultipliers.MID,
      captain_mult_fwd: s.captainMultipliers.FWD,
      active_bench_enabled: s.activeBenchEnabled,
      coaches_enabled: s.coachesEnabled,
      captains_enabled: s.captainsEnabled,
      victory_bonus_enabled: s.victoryBonusEnabled,
      allow_negative_multipliers: s.allowNegativeMultipliers,
      allow_decimals: s.allowDecimals,
      playoffs_enabled: s.playoffsEnabled,
      playoff_clauses_enabled: s.playoffClausesEnabled,
    });

    const { data: member, error: mErr } = await admin
      .from("league_members")
      .insert({
        league_id: league.id,
        user_id: user.id,
        team_name: input.teamName.trim() || "Mi Club FC",
        is_admin: true,
      })
      .select("id")
      .single();

    if (mErr || !member) {
      return { ok: false, message: mErr?.message ?? "Error al unirte como creador." };
    }

    await assignBalancedInitialSquad(
      league.id,
      user.id,
      member.id,
      s.initialBudgetTotal,
      input.startRound
    );

    // Publicar 10 jugadores libres en market_listings y 3 entrenadores en coach_market_listings
    const { data: rostered } = await admin
      .from("rosters")
      .select("player_id")
      .eq("league_id", league.id);
    const takenSet = new Set((rostered ?? []).map((r) => r.player_id));
    const { data: freePlayers } = await admin
      .from("players")
      .select("id, market_value, manual_market_value")
      .order("market_value", { ascending: false })
      .limit(40);
    const dailyCount = Math.max(4, Math.min(25, s.marketDailyPlayersCount ?? 10));
    const refreshesPerDay = Math.max(1, Math.min(4, s.marketRefreshesPerDay ?? 1));
    const intervalHours = 24 / refreshesPerDay;
    const expiresAt = new Date(Date.now() + intervalHours * 3600 * 1000).toISOString();
    const initialListings = (freePlayers ?? [])
      .filter((p) => !takenSet.has(p.id))
      .sort(() => Math.random() - 0.5)
      .slice(0, dailyCount)
      .map((p) => ({
        league_id: league.id,
        player_id: p.id,
        expires_at: expiresAt,
        base_price: Number(p.manual_market_value ?? p.market_value ?? 1_000_000),
      }));
    if (initialListings.length > 0) {
      await admin.from("market_listings").insert(initialListings);
    }

    const { data: freeCoaches } = await admin.from("coaches").select("id, market_value").limit(3);
    if (freeCoaches && freeCoaches.length > 0) {
      await admin.from("coach_market_listings").insert(
        freeCoaches.map((c) => ({
          league_id: league.id,
          coach_id: c.id,
          expires_at: expiresAt,
          base_price: Number(c.market_value ?? 4_500_000),
        }))
      );
    }

    await admin.from("matchdays").insert({
      league_id: league.id,
      round_number: input.startRound,
      start_time: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
      status: "upcoming",
      is_playoff: false,
    });

    await admin.from("activity_events").insert({
      league_id: league.id,
      event_type: "system",
      title: `Liga "${input.name.trim()}" creada`,
      description: `Código de invitación: ${inviteCode}. Mercado inicial publicado con 10 jugadores y 3 entrenadores.`,
    });

    return {
      ok: true,
      leagueId: league.id,
      inviteCode,
      message: `Liga real "${input.name}" creada en Supabase. Código de invitación: ${inviteCode}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Error creando liga en Supabase.",
    };
  }
}

export async function joinRealLeagueByCodeAction(
  inviteCode: string,
  teamName: string
): Promise<{ ok: boolean; message: string; leagueId?: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { ok: false, message: "Debes iniciar sesión en /login para unirte a una liga real." };
    }

    const admin = createSupabaseAdminClient();
    const clean = inviteCode.trim().toUpperCase();
    const { data: league } = await admin
      .from("leagues")
      .select("id, name, current_round, league_settings(initial_budget_total)")
      .eq("invite_code", clean)
      .single();

    if (!league) {
      return { ok: false, message: `No existe ninguna liga en Supabase con el código "${clean}".` };
    }

    const { data: already } = await admin
      .from("league_members")
      .select("id")
      .eq("league_id", league.id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (already) {
      return { ok: true, message: `Ya formas parte de "${league.name}".`, leagueId: league.id };
    }

    const { data: member, error: mErr } = await admin
      .from("league_members")
      .insert({
        league_id: league.id,
        user_id: user.id,
        team_name: teamName.trim() || "Mi Club FC",
        is_admin: false,
      })
      .select("id")
      .single();

    if (mErr || !member) {
      return { ok: false, message: mErr?.message ?? "No se pudo completar la unión." };
    }

    const settingsRow = Array.isArray(league.league_settings)
      ? league.league_settings[0]
      : league.league_settings;
    const initialBudget = Number(settingsRow?.initial_budget_total ?? 50_000_000);

    await assignBalancedInitialSquad(
      league.id,
      user.id,
      member.id,
      initialBudget,
      league.current_round
    );

    return {
      ok: true,
      message: `¡Te has unido a "${league.name}"! Plantilla inicial equilibrada asignada en Supabase.`,
      leagueId: league.id,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Error al unirse a la liga.",
    };
  }
}

export async function deleteRealLeagueAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "Sesión no iniciada." };

    const admin = createSupabaseAdminClient();
    const { data: member } = await admin
      .from("league_members")
      .select("is_admin")
      .eq("league_id", leagueId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!member?.is_admin) {
      return {
        ok: false,
        message: "Solo el creador/administrador de la liga puede eliminarla.",
      };
    }

    const { error } = await admin.from("leagues").delete().eq("id", leagueId);
    if (error) return { ok: false, message: error.message };

    return { ok: true, message: "Liga eliminada permanentemente." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Error eliminando la liga.",
    };
  }
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}
