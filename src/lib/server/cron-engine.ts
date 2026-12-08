import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  addDays,
  applyScoreMultipliers,
  calculateDailyMarketValue,
  calculateInitialClause,
  calculateMatchdayPoints,
  calculateNewMarketValue,
  DEFAULT_LEAGUE_SETTINGS,
  generateRoundRobinPairs,
  roundScore,
  simulatePlayerStat,
} from "@/lib/rules";
import { formatEuros } from "@/lib/format";
import { LeagueSettings, Player, Position } from "@/lib/types";

function mapSettings(row: Record<string, unknown> | null): LeagueSettings {
  if (!row) return DEFAULT_LEAGUE_SETTINGS;
  return {
    clauseCommissionRate: Number(row.clause_commission_rate ?? 0.02),
    sellerCompensationRate: Number(row.seller_compensation_rate ?? 0.005),
    clauseRaiseCostRatio: Number(row.clause_raise_cost_ratio ?? 0.5),
    clauseLockDays: Number(row.clause_lock_days ?? 7),
    initialBudgetTotal: Number(row.initial_budget_total ?? 50_000_000),
    minSquadSize: Number(row.min_squad_size ?? 12),
    marketDailyPlayersCount: Number(row.market_daily_players_count ?? 10),
    marketDailyCoachesCount: Number(row.market_daily_coaches_count ?? 3),
    marketRefreshesPerDay: (Math.max(
      1,
      Math.min(4, Number(row.market_refreshes_per_day ?? 1))
    ) as 1 | 2 | 3 | 4),
    maxSameClubInLineup: Number(row.max_same_club_in_lineup ?? 3),
    prizePerPoint: Number(row.prize_per_point ?? 100_000),
    prizeH2HWin: Number(row.prize_h2h_win ?? 1_000_000),
    captainMultipliers: {
      GK: Number(row.captain_mult_gk ?? 2.0),
      DEF: Number(row.captain_mult_def ?? 1.75),
      MID: Number(row.captain_mult_mid ?? 1.5),
      FWD: Number(row.captain_mult_fwd ?? 1.2),
    },
    activeBenchEnabled: Boolean(row.active_bench_enabled ?? true),
    coachesEnabled: Boolean(row.coaches_enabled ?? true),
    captainsEnabled: Boolean(row.captains_enabled ?? true),
    victoryBonusEnabled: Boolean(row.victory_bonus_enabled ?? true),
    allowNegativeMultipliers: Boolean(row.allow_negative_multipliers ?? false),
    allowDecimals: Boolean(row.allow_decimals ?? true),
    playoffsEnabled: Boolean(row.playoffs_enabled ?? true),
    playoffClausesEnabled: Boolean(row.playoff_clauses_enabled ?? true),
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Genera (si aún no existen) los enfrentamientos 1v1 Round-Robin para una jornada en PostgreSQL.
 */
export async function ensureRoundRobinFixturesForMatchday(
  leagueId: string,
  matchdayId: string,
  roundNumber: number
): Promise<number> {
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("h2h_fixtures")
    .select("id")
    .eq("league_id", leagueId)
    .eq("round_number", roundNumber);

  if (existing && existing.length > 0) {
    return existing.length;
  }

  const { data: members } = await admin
    .from("league_members")
    .select("user_id")
    .eq("league_id", leagueId)
    .order("joined_at", { ascending: true });

  const userIds = (members ?? []).map((m) => m.user_id);
  if (userIds.length < 2) return 0;

  const pairs = generateRoundRobinPairs(userIds, roundNumber);
  if (pairs.length === 0) return 0;

  await admin.from("h2h_fixtures").insert(
    pairs.map(([homeUserId, awayUserId]) => ({
      league_id: leagueId,
      matchday_id: matchdayId,
      round_number: roundNumber,
      home_user_id: homeUserId,
      away_user_id: awayUserId,
      stage: "regular",
    }))
  );

  return pairs.length;
}

/**
 * CRON 1 — 06:00 AM Diario:
 * Resuelve pujas ocultas de jugadores y entrenadores, caduca ofertas 24h y renueva el mercado.
 */
export async function runDailyMarketCron(targetLeagueId?: string) {
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const leaguesQuery = admin.from("leagues").select("id, name, current_round");
  const { data: leagues } = targetLeagueId
    ? await leaguesQuery.eq("id", targetLeagueId)
    : await leaguesQuery;

  let resolvedPlayerTransfers = 0;
  let resolvedCoachTransfers = 0;
  let expiredOffers = 0;

  for (const league of leagues ?? []) {
    const [{ data: settingsRow }, { data: members }, { data: finances }] = await Promise.all([
      admin.from("league_settings").select("*").eq("league_id", league.id).maybeSingle(),
      admin
        .from("league_members")
        .select("user_id, team_name, profiles(username)")
        .eq("league_id", league.id),
      admin
        .from("league_member_finances")
        .select("member_id, user_id, budget")
        .eq("league_id", league.id),
    ]);

    const settings = mapSettings(settingsRow);
    const budgetByUser = new Map((finances ?? []).map((f) => [f.user_id, Number(f.budget)]));
    const usernameByUser = new Map(
      (members ?? []).map((m) => {
        const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
        return [m.user_id, p?.username ?? m.team_name];
      })
    );

    // 1. Caducar ofertas formales > 24h
    const { data: expData } = await admin
      .from("clause_attempts_offers")
      .update({ status: "expired" })
      .eq("league_id", league.id)
      .eq("status", "pending")
      .lte("expires_at", nowIso)
      .select("id");
    expiredOffers += expData?.length ?? 0;

    // 2. Resolver pujas ocultas de jugadores (solo si el ciclo actual del mercado ya expiró o se fuerza para una liga)
    const { data: listings } = await admin
      .from("market_listings")
      .select("id, player_id, base_price, expires_at, players(short_name, market_value, manual_market_value)")
      .eq("league_id", league.id);

    const marketDue =
      Boolean(targetLeagueId) ||
      !listings ||
      listings.length === 0 ||
      listings.some((l) => new Date(l.expires_at).getTime() <= Date.now());

    if (!marketDue) {
      continue;
    }

    const { data: allBids } = await admin
      .from("market_bids")
      .select("id, listing_id, user_id, amount, created_at")
      .eq("league_id", league.id)
      .order("amount", { ascending: false })
      .order("created_at", { ascending: true });

    for (const listing of listings ?? []) {
      const winner = (allBids ?? []).find((b) => b.listing_id === listing.id);
      if (!winner) continue;

      const pl = Array.isArray(listing.players) ? listing.players[0] : listing.players;
      const marketVal = Number(pl?.manual_market_value ?? pl?.market_value ?? listing.base_price);
      const lockedUntil = addDays(nowIso, settings.clauseLockDays);
      const initialClause = calculateInitialClause(Number(winner.amount), marketVal);

      const { data: insertedRoster } = await admin
        .from("rosters")
        .insert({
          league_id: league.id,
          user_id: winner.user_id,
          player_id: listing.player_id,
          is_lined_up: false,
          clause_locked_until: lockedUntil,
          is_playoff_protected: false,
        })
        .select("id")
        .single();

      if (!insertedRoster) continue;

      await admin.from("roster_secrets").insert({
        roster_id: insertedRoster.id,
        user_id: winner.user_id,
        secret_clause: initialClause,
      });

      const nextBudget = (budgetByUser.get(winner.user_id) ?? 0) - Number(winner.amount);
      budgetByUser.set(winner.user_id, nextBudget);
      await admin
        .from("league_member_finances")
        .update({ budget: nextBudget, updated_at: nowIso })
        .eq("league_id", league.id)
        .eq("user_id", winner.user_id);

      await admin.from("ownership_history").insert({
        league_id: league.id,
        target_type: "player",
        player_id: listing.player_id,
        user_id: winner.user_id,
        acquired_at_round: league.current_round,
        price: Number(winner.amount),
        method: "market",
      });

      await admin.from("activity_events").insert({
        league_id: league.id,
        event_type: "market",
        title: `Fichaje de mercado: ${pl?.short_name ?? "Jugador"}`,
        description: `${usernameByUser.get(winner.user_id) ?? "Mánager"} fichó a ${pl?.short_name ?? "jugador"} por ${formatEuros(Number(winner.amount))}.`,
        amount: Number(winner.amount),
      });

      resolvedPlayerTransfers += 1;
    }

    // 3. Resolver pujas ocultas de entrenadores (máx. 1 por mánager)
    const [{ data: coachListings }, { data: allCoachBids }, { data: existingCoachRosters }] =
      await Promise.all([
        admin
          .from("coach_market_listings")
          .select("id, coach_id, base_price, coaches(name, market_value)")
          .eq("league_id", league.id),
        admin
          .from("coach_market_bids")
          .select("id, listing_id, user_id, amount, created_at")
          .eq("league_id", league.id)
          .order("amount", { ascending: false })
          .order("created_at", { ascending: true }),
        admin.from("coach_rosters").select("user_id, coach_id").eq("league_id", league.id),
      ]);

    const usersWithCoach = new Set((existingCoachRosters ?? []).map((c) => c.user_id));

    for (const cListing of coachListings ?? []) {
      const winner = (allCoachBids ?? []).find(
        (b) => b.listing_id === cListing.id && !usersWithCoach.has(b.user_id)
      );
      if (!winner) continue;

      const cObj = Array.isArray(cListing.coaches) ? cListing.coaches[0] : cListing.coaches;
      const cVal = Number(cObj?.market_value ?? cListing.base_price);
      const lockedUntil = addDays(nowIso, settings.clauseLockDays);
      const initialClause = calculateInitialClause(Number(winner.amount), cVal);

      const { data: insertedCR } = await admin
        .from("coach_rosters")
        .insert({
          league_id: league.id,
          user_id: winner.user_id,
          coach_id: cListing.coach_id,
          clause_locked_until: lockedUntil,
        })
        .select("id")
        .single();

      if (!insertedCR) continue;
      usersWithCoach.add(winner.user_id);

      await admin.from("coach_roster_secrets").insert({
        coach_roster_id: insertedCR.id,
        user_id: winner.user_id,
        secret_clause: initialClause,
      });

      const nextBudget = (budgetByUser.get(winner.user_id) ?? 0) - Number(winner.amount);
      budgetByUser.set(winner.user_id, nextBudget);
      await admin
        .from("league_member_finances")
        .update({ budget: nextBudget, updated_at: nowIso })
        .eq("league_id", league.id)
        .eq("user_id", winner.user_id);

      await admin.from("ownership_history").insert({
        league_id: league.id,
        target_type: "coach",
        coach_id: cListing.coach_id,
        user_id: winner.user_id,
        acquired_at_round: league.current_round,
        price: Number(winner.amount),
        method: "market",
      });

      await admin.from("activity_events").insert({
        league_id: league.id,
        event_type: "market",
        title: `Nuevo entrenador: ${cObj?.name ?? "Entrenador"}`,
        description: `${usernameByUser.get(winner.user_id) ?? "Mánager"} fichó al entrenador ${cObj?.name ?? ""} por ${formatEuros(Number(winner.amount))}.`,
        amount: Number(winner.amount),
      });

      resolvedCoachTransfers += 1;
    }

    // 3b. Generar ofertas de La Máquina (±5% del valor de mercado) para jugadores puestos en venta
    const { data: listedForSale } = await admin
      .from("rosters")
      .select("id, players(market_value, manual_market_value)")
      .eq("league_id", league.id)
      .eq("is_listed_for_sale", true);

    for (const item of listedForSale ?? []) {
      const pl = Array.isArray(item.players) ? item.players[0] : item.players;
      const baseVal = Number(pl?.manual_market_value ?? pl?.market_value ?? 500_000);
      // Oferta aleatoria entre -5% y +5% del valor de mercado (redondeado a 10.000€)
      const factor = 0.95 + Math.random() * 0.1;
      const machineOffer = Math.max(500_000, Math.round((baseVal * factor) / 10_000) * 10_000);
      await admin
        .from("rosters")
        .update({ computer_offer_amount: machineOffer })
        .eq("id", item.id);
    }

    // 4. Renovar mercado diario (N jugadores configurables + 3 entrenadores libres)
    await admin.from("market_listings").delete().eq("league_id", league.id);
    await admin.from("coach_market_listings").delete().eq("league_id", league.id);

    const [{ data: takenPlayers }, { data: allPlayers }, { data: takenCoaches }, { data: allCoaches }] =
      await Promise.all([
        admin.from("rosters").select("player_id").eq("league_id", league.id),
        admin
          .from("players")
          .select("id, team_id, market_value, manual_market_value, last_points")
          .gte("market_value", 800_000),
        admin.from("coach_rosters").select("coach_id").eq("league_id", league.id),
        admin.from("coaches").select("id, market_value"),
      ]);

    const dailyPlayerCount = Math.max(4, Math.min(25, settings.marketDailyPlayersCount ?? 10));
    const refreshesPerDay = Math.max(1, Math.min(4, settings.marketRefreshesPerDay ?? 1));
    const intervalHours = 24 / refreshesPerDay;
    const takenPlayerSet = new Set((takenPlayers ?? []).map((r) => r.player_id));
    const shuffledCandidates = shuffle((allPlayers ?? []).filter((p) => !takenPlayerSet.has(p.id)));
    const freePool: typeof shuffledCandidates = [];
    const clubPickCount = new Map<number, number>();
    for (const p of shuffledCandidates) {
      if (freePool.length >= dailyPlayerCount) break;
      const tid = Number(p.team_id ?? 0);
      if ((clubPickCount.get(tid) ?? 0) >= 2) continue;
      freePool.push(p);
      clubPickCount.set(tid, (clubPickCount.get(tid) ?? 0) + 1);
    }
    const expiresAt = new Date(Date.now() + intervalHours * 3600 * 1000).toISOString();

    if (freePool.length > 0) {
      await admin.from("market_listings").insert(
        freePool.map((p) => ({
          league_id: league.id,
          player_id: p.id,
          expires_at: expiresAt,
          base_price: Number(p.manual_market_value ?? p.market_value ?? 1_000_000),
        }))
      );
    }

    const coachDailyCount = Math.max(1, Math.min(6, settings.marketDailyCoachesCount ?? 3));
    const takenCoachSet = new Set((takenCoaches ?? []).map((c) => c.coach_id));
    const freeCoachPool = shuffle((allCoaches ?? []).filter((c) => !takenCoachSet.has(c.id))).slice(
      0,
      coachDailyCount
    );

    if (freeCoachPool.length > 0) {
      await admin.from("coach_market_listings").insert(
        freeCoachPool.map((c) => ({
          league_id: league.id,
          coach_id: c.id,
          expires_at: expiresAt,
          base_price: Number(c.market_value ?? 4_500_000),
        }))
      );
    }
  }

  // 5. Actualización DIARIA de valores de mercado (estilo Mister Fantasy, 06:00 AM)
  // Combina rendimiento reciente (last_points) + actividad/demanda en las ligas,
  // respetando siempre manual_market_value.
  if (!targetLeagueId) {
    const [{ data: globalPlayers }, { data: recentTransfers }] = await Promise.all([
      admin
        .from("players")
        .select("id, market_value, manual_market_value, last_points")
        .is("manual_market_value", null),
      admin
        .from("ownership_history")
        .select("player_id")
        .eq("target_type", "player")
        .limit(200),
    ]);

    const demandByPlayer = new Map<string, number>();
    for (const tr of recentTransfers ?? []) {
      if (!tr.player_id) continue;
      demandByPlayer.set(tr.player_id, (demandByPlayer.get(tr.player_id) ?? 0) + 1);
    }

    for (const pl of globalPlayers ?? []) {
      const currVal = Number(pl.market_value ?? 1_000_000);
      const lastPts = Number(pl.last_points ?? 4);
      const demand = Math.min(3, demandByPlayer.get(pl.id) ?? 0);
      const nextVal = calculateDailyMarketValue(currVal, lastPts, demand);
      if (nextVal !== currVal) {
        await admin
          .from("players")
          .update({ previous_market_value: currVal, market_value: nextVal })
          .eq("id", pl.id);
      }
    }
  }

  return {
    ok: true,
    leaguesProcessed: leagues?.length ?? 0,
    resolvedPlayerTransfers,
    resolvedCoachTransfers,
    expiredOffers,
  };
}

/**
 * CRON 2 — Pre-Jornada:
 * Congela alineaciones en lineup_snapshots, marca had_negative_budget (0 pts),
 * genera los cruces 1v1 Round-Robin si faltan y cambia la jornada a 'live'.
 */
export async function runPreMatchdayCron(targetLeagueId?: string) {
  const admin = createSupabaseAdminClient();
  const leaguesQuery = admin.from("leagues").select("id, name, current_round");
  const { data: leagues } = targetLeagueId
    ? await leaguesQuery.eq("id", targetLeagueId)
    : await leaguesQuery;

  let startedLeagues = 0;
  let snapshotsCreated = 0;

  for (const league of leagues ?? []) {
    let { data: matchday } = await admin
      .from("matchdays")
      .select("id, round_number, status")
      .eq("league_id", league.id)
      .eq("round_number", league.current_round)
      .maybeSingle();

    if (!matchday) {
      const { data: created } = await admin
        .from("matchdays")
        .insert({
          league_id: league.id,
          round_number: league.current_round,
          start_time: new Date().toISOString(),
          status: "upcoming",
          is_playoff: false,
        })
        .select("id, round_number, status")
        .single();
      matchday = created;
    }

    if (!matchday || matchday.status !== "upcoming") continue;

    await ensureRoundRobinFixturesForMatchday(league.id, matchday.id, league.current_round);

    const [{ data: members }, { data: finances }, { data: rosters }, { data: coachRosters }] =
      await Promise.all([
        admin
          .from("league_members")
          .select("user_id, captain_player_id, active_bench_player_id")
          .eq("league_id", league.id),
        admin
          .from("league_member_finances")
          .select("user_id, budget")
          .eq("league_id", league.id),
        admin
          .from("rosters")
          .select("user_id, player_id, is_lined_up")
          .eq("league_id", league.id)
          .eq("is_lined_up", true),
        admin
          .from("coach_rosters")
          .select("user_id, coaches(teams(short_code))")
          .eq("league_id", league.id),
      ]);

    const budgetByUser = new Map((finances ?? []).map((f) => [f.user_id, Number(f.budget)]));
    const coachTeamByUser = new Map<string, string | null>();
    for (const cr of coachRosters ?? []) {
      const cObj = Array.isArray(cr.coaches) ? cr.coaches[0] : cr.coaches;
      const tObj = cObj ? (Array.isArray(cObj.teams) ? cObj.teams[0] : cObj.teams) : null;
      coachTeamByUser.set(cr.user_id, tObj?.short_code ?? null);
    }

    const snapshots = (members ?? []).map((m) => ({
      league_id: league.id,
      matchday_id: matchday.id,
      user_id: m.user_id,
      player_ids: (rosters ?? []).filter((r) => r.user_id === m.user_id).map((r) => r.player_id),
      captain_player_id: m.captain_player_id ?? null,
      active_bench_player_id: m.active_bench_player_id ?? null,
      coach_team_short: coachTeamByUser.get(m.user_id) ?? null,
      had_negative_budget: (budgetByUser.get(m.user_id) ?? 0) < 0,
    }));

    if (snapshots.length > 0) {
      await admin
        .from("lineup_snapshots")
        .upsert(snapshots, { onConflict: "matchday_id,user_id" });
      snapshotsCreated += snapshots.length;
    }

    await admin.from("matchdays").update({ status: "live" }).eq("id", matchday.id);

    await admin.from("activity_events").insert({
      league_id: league.id,
      event_type: "matchday",
      title: `Jornada ${league.current_round} en juego`,
      description: `Alineaciones congeladas para ${snapshots.length} mánagers. Los clubes con saldo negativo puntuarán 0.`,
    });

    startedLeagues += 1;
  }

  return { ok: true, startedLeagues, snapshotsCreated };
}

/**
 * Descarga estadísticas reales de una jornada desde API-Football v3 (La Liga 2026/27)
 * y las persiste en public.player_match_stats.
 */
async function syncRealMatchdayStatsFromApiFootball(
  roundNumber: number,
  allowFallbackSimulation: boolean
): Promise<{ count: number; source: "cached" | "api_football" | "simulated_fallback" | "pending" }> {
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("player_match_stats")
    .select("player_id")
    .eq("round_number", roundNumber)
    .limit(1);

  if (existing && existing.length > 0) {
    return { count: existing.length, source: "cached" };
  }

  const { data: dbPlayers } = await admin
    .from("players")
    .select("id, api_football_id, position, manual_position, team_id, teams(short_code)");

  const playerByApiId = new Map(
    (dbPlayers ?? []).map((p) => [
      p.api_football_id,
      {
        id: p.id,
        position: (p.manual_position ?? p.position) as Position,
      },
    ])
  );

  const apiKey = process.env.API_FOOTBALL_KEY;
  if (apiKey) {
    try {
      const roundParam = encodeURIComponent(`Regular Season - ${roundNumber}`);
      const fixRes = await fetch(
        `https://v3.football.api-sports.io/fixtures?league=140&season=2026&round=${roundParam}`,
        { headers: { "x-apisports-key": apiKey } }
      );
      const fixJson = await fixRes.json();
      const fixtures = (fixJson?.response ?? []) as Array<{
        fixture: { id: number; status: { short: string } };
        teams: { home: { id: number; winner: boolean | null }; away: { id: number; winner: boolean | null } };
        goals: { home: number | null; away: number | null };
      }>;

      const finished = fixtures.filter((f) =>
        ["FT", "AET", "PEN"].includes(f.fixture?.status?.short)
      );

      if (finished.length > 0) {
        const rowsToInsert: Array<Record<string, unknown>> = [];

        for (const fix of finished) {
          const pRes = await fetch(
            `https://v3.football.api-sports.io/fixtures/players?fixture=${fix.fixture.id}`,
            { headers: { "x-apisports-key": apiKey } }
          );
          const pJson = await pRes.json();
          const teamBlocks = (pJson?.response ?? []) as Array<{
            team: { id: number };
            players: Array<{
              player: { id: number };
              statistics: Array<{
                games: { minutes: number | null; rating: string | null };
                goals: { total: number | null; assists: number | null };
                cards: { yellow: number | null; red: number | null };
              }>;
            }>;
          }>;

          for (const tb of teamBlocks) {
            const isHome = tb.team.id === fix.teams.home.id;
            const teamWon = isHome ? Boolean(fix.teams.home.winner) : Boolean(fix.teams.away.winner);
            const goalsConceded = isHome ? Number(fix.goals.away ?? 0) : Number(fix.goals.home ?? 0);

            for (const entry of tb.players ?? []) {
              const matched = playerByApiId.get(entry.player.id);
              if (!matched) continue;
              const st = entry.statistics?.[0];
              const minutesPlayed = Number(st?.games?.minutes ?? 0);
              const rating = Number(st?.games?.rating ?? 0) || (minutesPlayed > 0 ? 6.2 : 0);
              const goals = Number(st?.goals?.total ?? 0);
              const assists = Number(st?.goals?.assists ?? 0);
              const yellowCount = Number(st?.cards?.yellow ?? 0);
              const doubleYellowCard = yellowCount >= 2;
              const yellowCard = yellowCount === 1;
              const redCard = !doubleYellowCard && Number(st?.cards?.red ?? 0) > 0;
              const cleanSheet = minutesPlayed >= 60 && goalsConceded === 0;

              const basePoints = calculateMatchdayPoints(matched.position, {
                minutesPlayed,
                rating,
                goals,
                assists,
                cleanSheet,
                yellowCard,
                doubleYellowCard,
                redCard,
                ownGoal: false,
                teamWonRealMatch: teamWon,
              });

              rowsToInsert.push({
                round_number: roundNumber,
                player_id: matched.id,
                minutes_played: minutesPlayed,
                rating,
                goals,
                assists,
                clean_sheet: cleanSheet,
                yellow_card: yellowCard,
                double_yellow_card: doubleYellowCard,
                red_card: redCard,
                own_goal: false,
                team_won_real_match: teamWon,
                base_points: basePoints,
              });
            }
          }
        }

        if (rowsToInsert.length > 0) {
          await admin
            .from("player_match_stats")
            .upsert(rowsToInsert, { onConflict: "round_number,player_id" });
          return { count: rowsToInsert.length, source: "api_football" };
        }
      }
    } catch {
      // Si falla API-Football, no rompemos el proceso
    }
  }

  if (!allowFallbackSimulation) {
    return { count: 0, source: "pending" };
  }

  // Fallback solo si el Admin ejecuta cierre manual en pretemporada para pruebas
  const simRows = (dbPlayers ?? []).map((p) => {
    const pos = (p.manual_position ?? p.position) as Position;
    const sim = simulatePlayerStat({ id: p.id, position: pos, status: "available" } as Player);
    return {
      round_number: roundNumber,
      player_id: p.id,
      minutes_played: sim.minutesPlayed,
      rating: sim.rating,
      goals: sim.goals,
      assists: sim.assists,
      clean_sheet: sim.cleanSheet,
      yellow_card: sim.yellowCard,
      red_card: sim.redCard,
      own_goal: sim.ownGoal,
      team_won_real_match: sim.teamWonRealMatch,
      base_points: sim.points,
    };
  });

  if (simRows.length > 0) {
    for (let i = 0; i < simRows.length; i += 200) {
      await admin
        .from("player_match_stats")
        .upsert(simRows.slice(i, i + 200), { onConflict: "round_number,player_id" });
    }
  }
  return { count: simRows.length, source: "simulated_fallback" };
}

/**
 * CRON 3 — Post-Jornada:
 * Descarga notas de API-Football, aplica multiplicadores (Capitán, Entrenador +20%,
 * Bonus Victoria +20%, Suplente Activo 80%), liquida 1v1, abona primas,
 * actualiza valores ±15% (respetando manual_market_value) y abre la siguiente jornada.
 */
export async function runPostMatchdayCron(
  targetLeagueId?: string,
  options?: { allowFallbackSimulation?: boolean }
) {
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const leaguesQuery = admin.from("leagues").select("id, name, current_round");
  const { data: leagues } = targetLeagueId
    ? await leaguesQuery.eq("id", targetLeagueId)
    : await leaguesQuery;

  let finishedLeagues = 0;
  let lastSource = "pending";
  const updatedMarketRounds = new Set<number>();

  for (const league of leagues ?? []) {
    const { data: matchday } = await admin
      .from("matchdays")
      .select("id, round_number, status")
      .eq("league_id", league.id)
      .eq("round_number", league.current_round)
      .maybeSingle();

    if (!matchday || matchday.status !== "live") continue;

    const syncRes = await syncRealMatchdayStatsFromApiFootball(
      league.current_round,
      Boolean(options?.allowFallbackSimulation)
    );
    lastSource = syncRes.source;

    if (syncRes.source === "pending") {
      continue;
    }

    const [
      { data: settingsRow },
      { data: snapshots },
      { data: fixtures },
      { data: stats },
      { data: players },
      { data: finances },
    ] = await Promise.all([
      admin.from("league_settings").select("*").eq("league_id", league.id).maybeSingle(),
      admin.from("lineup_snapshots").select("*").eq("matchday_id", matchday.id),
      admin
        .from("h2h_fixtures")
        .select("*")
        .eq("league_id", league.id)
        .eq("round_number", league.current_round),
      admin.from("player_match_stats").select("*").eq("round_number", league.current_round),
      admin
        .from("players")
        .select("id, position, manual_position, market_value, manual_market_value, total_points, teams(short_code)"),
      admin.from("league_member_finances").select("user_id, budget").eq("league_id", league.id),
    ]);

    const settings = mapSettings(settingsRow);
    const statByPlayer = new Map((stats ?? []).map((s) => [s.player_id, s]));
    const playerInfoMap = new Map(
      (players ?? []).map((p) => {
        const tObj = Array.isArray(p.teams) ? p.teams[0] : p.teams;
        return [
          p.id,
          {
            position: (p.manual_position ?? p.position) as Position,
            teamShort: tObj?.short_code ?? "",
            marketValue: Number(p.market_value ?? 1_000_000),
            hasManualValue: p.manual_market_value !== null,
            totalPoints: Number(p.total_points ?? 0),
          },
        ];
      })
    );
    const budgetByUser = new Map((finances ?? []).map((f) => [f.user_id, Number(f.budget)]));

    // 1. Calcular puntos fantasy totales de cada mánager
    const userScores = new Map<string, number>();

    for (const snap of snapshots ?? []) {
      if (snap.had_negative_budget) {
        userScores.set(snap.user_id, 0);
        continue;
      }

      let total = 0;
      const starterIds = Array.isArray(snap.player_ids) ? (snap.player_ids as string[]) : [];

      // Penalización por hueco vacío en el 11 titular: -4 puntos por cada posición sin cubrir
      const emptySlots = Math.max(0, 11 - starterIds.length);
      if (emptySlots > 0) {
        total -= emptySlots * 4;
      }

      for (const pid of starterIds) {
        const st = statByPlayer.get(pid);
        const info = playerInfoMap.get(pid);
        if (!st || !info) continue;
        total += applyScoreMultipliers(
          Number(st.base_points ?? 0),
          {
            position: info.position,
            isCaptain: snap.captain_player_id === pid,
            hasCoachSynergy: Boolean(snap.coach_team_short && snap.coach_team_short === info.teamShort),
            teamWonRealMatch: Boolean(st.team_won_real_match),
            isActiveBench: false,
          },
          settings
        );
      }

      if (settings.activeBenchEnabled && snap.active_bench_player_id) {
        const st = statByPlayer.get(snap.active_bench_player_id);
        const info = playerInfoMap.get(snap.active_bench_player_id);
        if (st && info) {
          total += applyScoreMultipliers(
            Number(st.base_points ?? 0),
            {
              position: info.position,
              isCaptain: false,
              hasCoachSynergy: Boolean(
                snap.coach_team_short && snap.coach_team_short === info.teamShort
              ),
              teamWonRealMatch: Boolean(st.team_won_real_match),
              isActiveBench: true,
            },
            settings
          );
        }
      }

      userScores.set(snap.user_id, roundScore(total, settings.allowDecimals));
    }

    // 2. Liquidar H2H y abonar primas
    for (const fix of fixtures ?? []) {
      const homeScore = userScores.get(fix.home_user_id) ?? 0;
      const awayScore = userScores.get(fix.away_user_id) ?? 0;

      await admin
        .from("h2h_fixtures")
        .update({ home_score: homeScore, away_score: awayScore })
        .eq("id", fix.id);

      const homePrize =
        Math.max(0, Math.round(homeScore * settings.prizePerPoint)) +
        (homeScore > awayScore ? settings.prizeH2HWin : 0);
      const awayPrize =
        Math.max(0, Math.round(awayScore * settings.prizePerPoint)) +
        (awayScore > homeScore ? settings.prizeH2HWin : 0);

      if (homePrize > 0) {
        const nextHome = (budgetByUser.get(fix.home_user_id) ?? 0) + homePrize;
        budgetByUser.set(fix.home_user_id, nextHome);
        await admin
          .from("league_member_finances")
          .update({ budget: nextHome, updated_at: nowIso })
          .eq("league_id", league.id)
          .eq("user_id", fix.home_user_id);
      }

      if (awayPrize > 0) {
        const nextAway = (budgetByUser.get(fix.away_user_id) ?? 0) + awayPrize;
        budgetByUser.set(fix.away_user_id, nextAway);
        await admin
          .from("league_member_finances")
          .update({ budget: nextAway, updated_at: nowIso })
          .eq("league_id", league.id)
          .eq("user_id", fix.away_user_id);
      }
    }

    // 3. Actualizar valores de mercado (±15%) una sola vez por jornada global
    if (!updatedMarketRounds.has(league.current_round)) {
      updatedMarketRounds.add(league.current_round);
      for (const st of stats ?? []) {
        const info = playerInfoMap.get(st.player_id);
        if (!info) continue;
        const pts = Number(st.base_points ?? 0);
        const nextVal = info.hasManualValue
          ? info.marketValue
          : calculateNewMarketValue(info.marketValue, pts);

        await admin
          .from("players")
          .update({
            previous_market_value: info.marketValue,
            market_value: nextVal,
            last_points: pts,
            total_points: info.totalPoints + pts,
          })
          .eq("id", st.player_id);
      }
    }

    // 4. Cerrar jornada actual y abrir la siguiente
    await admin.from("matchdays").update({ status: "finished" }).eq("id", matchday.id);

    const nextRound = Math.min(38, league.current_round + 1);
    await admin.from("leagues").update({ current_round: nextRound }).eq("id", league.id);

    if (nextRound > league.current_round) {
      const { data: nextMd } = await admin
        .from("matchdays")
        .upsert(
          {
            league_id: league.id,
            round_number: nextRound,
            start_time: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
            status: "upcoming",
            is_playoff: false,
          },
          { onConflict: "league_id,round_number" }
        )
        .select("id")
        .single();

      if (nextMd) {
        await ensureRoundRobinFixturesForMatchday(league.id, nextMd.id, nextRound);
      }
    }

    await admin.from("activity_events").insert({
      league_id: league.id,
      event_type: "matchday",
      title: `Jornada ${league.current_round} finalizada`,
      description: `Notas liquidadas, resultados 1v1 cerrados y primas abonadas. Ya puedes preparar la Jornada ${nextRound}.`,
    });

    finishedLeagues += 1;
  }

  return { ok: true, finishedLeagues, statsSource: lastSource };
}
