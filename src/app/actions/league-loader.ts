"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  FormationKey,
  LeagueSettings,
  LeagueState,
  Player,
  Position,
  Profile,
} from "@/lib/types";
import { DEFAULT_LEAGUE_SETTINGS } from "@/lib/rules";
import realSeasonStats2026 from "@/lib/real-season-stats-2026.json";

type RealSeasonStatEntry = {
  matchesPlayed: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  yellowCards: number;
  redCards: number;
  ratingSum: number;
  bestRoundPoints: number;
  totalPoints: number;
  lastPoints: number;
};

const REAL_STATS_MAP = realSeasonStats2026 as Record<string, RealSeasonStatEntry>;

const ACCENT_COLORS = [
  "#14532D",
  "#1D4ED8",
  "#B45309",
  "#0F766E",
  "#991B1B",
  "#4338CA",
  "#334155",
  "#047857",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export async function loadRealLeagueStateAction(
  requestedLeagueId?: string
): Promise<{
  authenticated: boolean;
  leagues: { id: string; name: string; inviteCode: string; currentRound: number; memberCount: number }[];
  activeLeague: LeagueState | null;
}> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { authenticated: false, leagues: [], activeLeague: null };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { authenticated: false, leagues: [], activeLeague: null };
  }

  const admin = createSupabaseAdminClient();

  const { data: myMemberships } = await admin
    .from("league_members")
    .select("league_id, leagues(id, name, invite_code, current_round, created_at_round)")
    .eq("user_id", user.id);

  const leagueSummaries = (myMemberships ?? [])
    .map((m) => (Array.isArray(m.leagues) ? m.leagues[0] : m.leagues))
    .filter((lg): lg is NonNullable<typeof lg> => Boolean(lg));

  if (leagueSummaries.length === 0) {
    return { authenticated: true, leagues: [], activeLeague: null };
  }

  const targetLg =
    (requestedLeagueId ? leagueSummaries.find((l) => l.id === requestedLeagueId) : null) ??
    leagueSummaries[0];

  const leagueId = targetLg.id;

  const [
    { data: settingsRow },
    { data: members },
    { data: myFinance },
    { data: teams },
    { data: players },
    { data: coaches },
    { data: rosters },
    { data: mySecrets },
    { data: coachRosters },
    { data: myCoachSecrets },
    { data: listings },
    { data: myBids },
    { data: coachListings },
    { data: myCoachBids },
    { data: offers },
    { data: matchdays },
    { data: fixtures },
    { data: snapshots },
    { data: activities },
    { data: watchlists },
    { data: ownership },
    { data: draftRow },
    { data: draftPicks },
    { data: allMatchStats },
  ] = await Promise.all([
    admin.from("league_settings").select("*").eq("league_id", leagueId).maybeSingle(),
    admin
      .from("league_members")
      .select("id, user_id, team_name, is_admin, playoff_locks_remaining, formation, captain_player_id, active_bench_player_id, profiles(username)")
      .eq("league_id", leagueId),
    admin
      .from("league_member_finances")
      .select("budget")
      .eq("league_id", leagueId)
      .eq("user_id", user.id)
      .maybeSingle(),
    admin.from("teams").select("id, name, short_code, logo_url"),
    admin.from("players").select("*").order("market_value", { ascending: false }),
    admin.from("coaches").select("*").order("market_value", { ascending: false }),
    admin.from("rosters").select("*").eq("league_id", leagueId),
    admin.from("roster_secrets").select("roster_id, secret_clause").eq("user_id", user.id),
    admin.from("coach_rosters").select("*").eq("league_id", leagueId),
    admin.from("coach_roster_secrets").select("coach_roster_id, secret_clause").eq("user_id", user.id),
    admin.from("market_listings").select("*").eq("league_id", leagueId),
    admin.from("market_bids").select("*").eq("league_id", leagueId).eq("user_id", user.id),
    admin.from("coach_market_listings").select("*").eq("league_id", leagueId),
    admin.from("coach_market_bids").select("*, coach_market_listings(coach_id)").eq("league_id", leagueId).eq("user_id", user.id),
    admin
      .from("clause_attempts_offers")
      .select("*")
      .eq("league_id", leagueId)
      .or(`from_user_id.eq.${user.id},to_user_id.eq.${user.id}`)
      .order("created_at", { ascending: false }),
    admin.from("matchdays").select("*").eq("league_id", leagueId).order("round_number", { ascending: true }),
    admin.from("h2h_fixtures").select("*").eq("league_id", leagueId),
    admin.from("lineup_snapshots").select("*").eq("league_id", leagueId),
    admin
      .from("activity_events")
      .select("*")
      .eq("league_id", leagueId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin.from("watchlists").select("*").eq("league_id", leagueId).eq("user_id", user.id),
    admin.from("ownership_history").select("*").eq("league_id", leagueId),
    admin.from("draft_state").select("*").eq("league_id", leagueId).maybeSingle(),
    admin.from("draft_picks").select("*").eq("league_id", leagueId).order("pick_number", { ascending: true }),
    admin.from("player_match_stats").select("*"),
  ]);

  const teamById = new Map((teams ?? []).map((t) => [t.id, t]));
  const mySecretMap = new Map((mySecrets ?? []).map((s) => [s.roster_id, Number(s.secret_clause)]));
  const myCoachSecretMap = new Map(
    (myCoachSecrets ?? []).map((s) => [s.coach_roster_id, Number(s.secret_clause)])
  );

  const settings: LeagueSettings = settingsRow
    ? {
        clauseCommissionRate: Number(settingsRow.clause_commission_rate),
        sellerCompensationRate: Number(settingsRow.seller_compensation_rate),
        clauseRaiseCostRatio: Number(settingsRow.clause_raise_cost_ratio),
        clauseLockDays: Number(settingsRow.clause_lock_days),
        initialBudgetTotal: Number(settingsRow.initial_budget_total),
        minSquadSize: Number(settingsRow.min_squad_size),
        marketDailyPlayersCount: Number(settingsRow.market_daily_players_count ?? 10),
        marketDailyCoachesCount: Number(settingsRow.market_daily_coaches_count ?? 3),
        marketRefreshesPerDay: (Math.max(
          1,
          Math.min(4, Number(settingsRow.market_refreshes_per_day ?? 1))
        ) as 1 | 2 | 3 | 4),
        maxSameClubInLineup: Number(settingsRow.max_same_club_in_lineup),
        prizePerPoint: Number(settingsRow.prize_per_point),
        prizeH2HWin: Number(settingsRow.prize_h2h_win),
        captainMultipliers: {
          GK: Number(settingsRow.captain_mult_gk),
          DEF: Number(settingsRow.captain_mult_def),
          MID: Number(settingsRow.captain_mult_mid),
          FWD: Number(settingsRow.captain_mult_fwd),
        },
        activeBenchEnabled: Boolean(settingsRow.active_bench_enabled),
        coachesEnabled: Boolean(settingsRow.coaches_enabled),
        captainsEnabled: Boolean(settingsRow.captains_enabled),
        victoryBonusEnabled: Boolean(settingsRow.victory_bonus_enabled),
        allowNegativeMultipliers: Boolean(settingsRow.allow_negative_multipliers),
        allowDecimals: Boolean(settingsRow.allow_decimals),
        playoffsEnabled: Boolean(settingsRow.playoffs_enabled),
        playoffClausesEnabled: Boolean(settingsRow.playoff_clauses_enabled),
      }
    : DEFAULT_LEAGUE_SETTINGS;

  const profiles: Profile[] = (members ?? []).map((m, idx) => {
    const pObj = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    const uname = pObj?.username ?? "Mánager";
    return {
      id: m.user_id,
      username: uname,
      teamName: m.team_name,
      initials: getInitials(uname),
      accentColor: ACCENT_COLORS[idx % ACCENT_COLORS.length],
      // PRIVACIDAD ESTRICTA: solo el usuario autenticado recibe su propio saldo real
      budget: m.user_id === user.id ? Number(myFinance?.budget ?? 0) : 0,
      isAdmin: Boolean(m.is_admin),
      playoffLocksRemaining: Number(m.playoff_locks_remaining ?? 0),
    };
  });

  const ownershipByPlayer = new Map<string, Player["ownershipHistory"]>();
  for (const o of ownership ?? []) {
    if (o.target_type === "player" && o.player_id) {
      const arr = ownershipByPlayer.get(o.player_id) ?? [];
      arr.push({
        id: String(o.id),
        userId: o.user_id,
        acquiredAtRound: o.acquired_at_round,
        releasedAtRound: o.released_at_round,
        price: Number(o.price),
        method: o.method,
      });
      ownershipByPlayer.set(o.player_id, arr);
    }
  }

  const mappedPlayers: Player[] = (players ?? []).map((p) => {
    const team = teamById.get(p.team_id);
    const effectiveValue = Number(p.manual_market_value ?? p.market_value ?? 1_000_000);
    const realSt = p.api_football_id ? REAL_STATS_MAP[String(p.api_football_id)] : undefined;
    const totalPoints = Number(p.total_points || realSt?.totalPoints || 0);
    const lastPoints = Number(p.last_points || realSt?.lastPoints || 0);
    return {
      id: p.id,
      apiFootballId: p.api_football_id,
      name: p.name,
      shortName: p.short_name,
      teamName: team?.name ?? "La Liga",
      teamShort: team?.short_code ?? "LAL",
      teamLogoUrl: team?.logo_url ?? null,
      photoUrl: p.photo_url ?? null,
      position: (p.manual_position ?? p.position) as Position,
      marketValue: effectiveValue,
      previousMarketValue: Number(p.previous_market_value ?? effectiveValue),
      totalPoints,
      lastPoints,
      status: p.status,
      seasonStats: realSt
        ? {
            matchesPlayed: realSt.matchesPlayed,
            minutesPlayed: realSt.minutesPlayed,
            goals: realSt.goals,
            assists: realSt.assists,
            cleanSheets: realSt.cleanSheets,
            yellowCards: realSt.yellowCards,
            redCards: realSt.redCards,
            ratingSum: realSt.ratingSum,
            bestRoundPoints: realSt.bestRoundPoints,
          }
        : {
            matchesPlayed: 0,
            minutesPlayed: 0,
            goals: 0,
            assists: 0,
            cleanSheets: 0,
            yellowCards: 0,
            redCards: 0,
            ratingSum: 0,
            bestRoundPoints: lastPoints,
          },
      priceHistory: [{ round: targetLg.current_round, value: effectiveValue }],
      ownershipHistory: ownershipByPlayer.get(p.id) ?? [],
    };
  });

  const mappedCoaches = (coaches ?? []).map((c) => {
    const team = teamById.get(c.team_id);
    return {
      id: c.id,
      apiFootballId: c.api_football_id,
      name: c.name,
      teamName: team?.name ?? "La Liga",
      teamShort: team?.short_code ?? "LAL",
      teamLogoUrl: team?.logo_url ?? null,
      photoUrl: c.photo_url ?? null,
      marketValue: Number(c.manual_market_value ?? c.market_value ?? 4_500_000),
    };
  });

  const formations: Record<string, FormationKey> = {};
  const captains: Record<string, string | null> = {};
  const activeBench: Record<string, string | null> = {};
  for (const m of members ?? []) {
    formations[m.user_id] = (m.formation as FormationKey) || "4-3-3";
    captains[m.user_id] = m.captain_player_id ?? null;
    activeBench[m.user_id] = m.active_bench_player_id ?? null;
  }

  const activeLeague: LeagueState = {
    id: targetLg.id,
    name: targetLg.name,
    inviteCode: targetLg.invite_code,
    createdAtRound: targetLg.created_at_round,
    settings,
    simulatedDate: new Date().toISOString(),
    activeUserId: user.id,
    currentRound: targetLg.current_round,
    profiles,
    players: mappedPlayers,
    rosters: (rosters ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      playerId: r.player_id,
      isLinedUp: Boolean(r.is_lined_up),
      clauseLockedUntil: r.clause_locked_until,
      isPlayoffProtected: Boolean(r.is_playoff_protected),
      // PRIVACIDAD ESTRICTA: 0 para rivales, solo el propietario ve su cláusula
      secretClause: r.user_id === user.id ? mySecretMap.get(r.id) ?? 0 : 0,
      isListedForSale: Boolean(r.is_listed_for_sale),
      askingPrice: r.asking_price ? Number(r.asking_price) : null,
      listedForSaleAt: r.listed_for_sale_at ?? null,
      computerOfferAmount:
        r.user_id === user.id && r.computer_offer_amount ? Number(r.computer_offer_amount) : null,
    })),
    coaches: mappedCoaches,
    coachRosters: (coachRosters ?? []).map((cr) => ({
      id: cr.id,
      userId: cr.user_id,
      coachId: cr.coach_id,
      clauseLockedUntil: cr.clause_locked_until,
      secretClause: cr.user_id === user.id ? myCoachSecretMap.get(cr.id) ?? 0 : 0,
    })),
    coachMarketIds: (coachListings ?? []).map((cl) => cl.coach_id),
    coachMarketBids: (myCoachBids ?? [])
      .map((cb) => {
        const listing = Array.isArray(cb.coach_market_listings)
          ? cb.coach_market_listings[0]
          : cb.coach_market_listings;
        return {
          id: cb.id,
          coachId: listing?.coach_id ?? "",
          userId: cb.user_id,
          amount: Number(cb.amount),
          createdAt: cb.created_at,
        };
      })
      .filter((b) => Boolean(b.coachId)),
    formations,
    captains,
    activeBench,
    marketListings: (listings ?? []).map((l) => ({
      id: l.id,
      playerId: l.player_id,
      listedAt: l.listed_at,
      expiresAt: l.expires_at,
      basePrice: Number(l.base_price),
    })),
    marketBids: (myBids ?? []).map((b) => ({
      id: b.id,
      listingId: b.listing_id,
      userId: b.user_id,
      amount: Number(b.amount),
      createdAt: b.created_at,
    })),
    clauseOffers: (offers ?? []).map((o) => ({
      id: o.id,
      targetType: o.target_type,
      fromUserId: o.from_user_id,
      toUserId: o.to_user_id,
      playerId: o.target_type === "coach" ? o.coach_id : o.player_id,
      offerAmount: Number(o.offer_amount),
      commissionPaid: Number(o.commission_paid),
      status: o.status,
      createdAt: o.created_at,
      expiresAt: o.expires_at,
    })),
    matchdays: (matchdays ?? []).map((m) => {
      const statsByPlayer: LeagueState["matchdays"][number]["statsByPlayer"] = {};
      for (const s of allMatchStats ?? []) {
        if (s.round_number !== m.round_number) continue;
        statsByPlayer[s.player_id] = {
          playerId: s.player_id,
          minutesPlayed: Number(s.minutes_played ?? 0),
          rating: Number(s.rating ?? 0),
          goals: Number(s.goals ?? 0),
          assists: Number(s.assists ?? 0),
          cleanSheet: Boolean(s.clean_sheet),
          yellowCard: Boolean(s.yellow_card),
          doubleYellowCard: Boolean(s.double_yellow_card),
          redCard: Boolean(s.red_card),
          ownGoal: Boolean(s.own_goal),
          teamWonRealMatch: Boolean(s.team_won_real_match),
          points: Number(s.base_points ?? 0),
        };
      }
      return {
        id: m.id,
        roundNumber: m.round_number,
        startTime: m.start_time,
        status: m.status,
        isPlayoff: Boolean(m.is_playoff),
        statsByPlayer,
      };
    }),
    fixtures: (fixtures ?? []).map((f) => ({
      id: f.id,
      matchdayId: f.matchday_id,
      roundNumber: f.round_number,
      homeUserId: f.home_user_id,
      awayUserId: f.away_user_id,
      homeScore: f.home_score !== null ? Number(f.home_score) : null,
      awayScore: f.away_score !== null ? Number(f.away_score) : null,
      stage: f.stage,
      leg: f.leg ?? undefined,
      tieId: f.tie_id ?? undefined,
    })),
    lineupSnapshots: (snapshots ?? []).map((s) => ({
      matchdayId: s.matchday_id,
      userId: s.user_id,
      playerIds: Array.isArray(s.player_ids) ? s.player_ids : [],
      captainPlayerId: s.captain_player_id,
      activeBenchPlayerId: s.active_bench_player_id,
      coachTeamShort: s.coach_team_short,
      hadNegativeBudget: Boolean(s.had_negative_budget),
    })),
    activities: (activities ?? []).map((a) => ({
      id: a.id,
      timestamp: a.created_at,
      type: a.event_type,
      title: a.title,
      description: a.description,
      amount: a.amount ? Number(a.amount) : undefined,
    })),
    playoffs: {
      stage: (draftRow?.stage as LeagueState["playoffs"]["stage"]) ?? "inactive",
      seeding: Array.isArray(draftRow?.seeding) ? draftRow.seeding : [],
      byes: Array.isArray(draftRow?.byes) ? draftRow.byes : [],
      currentLeg: (draftRow?.current_leg as 1 | 2) ?? 1,
      franchiseSelections:
        (draftRow?.franchise_selections as Record<string, string[]>) ?? {},
      franchiseConfirmed:
        (draftRow?.franchise_confirmed as Record<string, boolean>) ?? {},
      draftOrder: Array.isArray(draftRow?.seeding) ? draftRow.seeding : [],
      draftRound: draftRow?.current_round ?? 1,
      draftPickIndex: draftRow?.current_pick_index ?? 0,
      draftTargetSquadSize: 11,
      draftPicks: (draftPicks ?? []).map((dp) => ({
        pickNumber: dp.pick_number,
        round: dp.round_number,
        userId: dp.user_id,
        playerId: dp.player_id,
        isAutoPick: Boolean(dp.is_auto_pick),
      })),
      turnExpiresAt: draftRow?.turn_expires_at ?? null,
      championUserId: draftRow?.champion_user_id ?? null,
    },
    watchlists: {
      [user.id]: (watchlists ?? [])
        .filter((w) => w.target_type === "player" && w.player_id)
        .map((w) => w.player_id),
    },
    coachWatchlists: {
      [user.id]: (watchlists ?? [])
        .filter((w) => w.target_type === "coach" && w.coach_id)
        .map((w) => w.coach_id),
    },
  };

  return {
    authenticated: true,
    leagues: leagueSummaries.map((l) => ({
      id: l.id,
      name: l.name,
      inviteCode: l.invite_code,
      currentRound: l.current_round,
      memberCount: l.id === leagueId ? profiles.length : 1,
    })),
    activeLeague,
  };
}

export async function updateRealLeagueSettingsAction(
  leagueId: string,
  s: LeagueSettings
): Promise<{ ok: boolean; message: string }> {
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
    .single();

  if (!member?.is_admin) {
    return { ok: false, message: "Solo el creador de la liga puede modificar la configuración." };
  }

  const basePayload = {
    league_id: leagueId,
    clause_commission_rate: s.clauseCommissionRate,
    seller_compensation_rate: s.sellerCompensationRate,
    clause_raise_cost_ratio: s.clauseRaiseCostRatio,
    clause_lock_days: s.clauseLockDays,
    initial_budget_total: s.initialBudgetTotal,
    min_squad_size: s.minSquadSize,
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
  };

  const fullPayload = {
    ...basePayload,
    market_daily_players_count: s.marketDailyPlayersCount ?? 10,
    market_daily_coaches_count: s.marketDailyCoachesCount ?? 3,
    market_refreshes_per_day: s.marketRefreshesPerDay ?? 1,
  };

  const { error } = await admin
    .from("league_settings")
    .upsert(fullPayload, { onConflict: "league_id" });

  if (error) {
    // Fallback automático si aún no se ejecutó 0006_all_settings_sync.sql en Supabase
    const { error: baseErr } = await admin
      .from("league_settings")
      .upsert(basePayload, { onConflict: "league_id" });
    if (baseErr) return { ok: false, message: baseErr.message };
    return {
      ok: true,
      message:
        "Configuración base guardada. Ejecuta el SQL 0006 en Supabase para guardar también tamaño/frecuencia del mercado.",
    };
  }
  return { ok: true, message: "Configuración guardada en Supabase." };
}
