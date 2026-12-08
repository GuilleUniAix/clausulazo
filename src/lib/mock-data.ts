import {
  ActivityEvent,
  ClauseOffer,
  CoachRosterEntry,
  FormationKey,
  H2HFixture,
  LeagueSettings,
  LeagueState,
  MarketListing,
  Matchday,
  Player,
  Position,
  Profile,
  RosterEntry,
} from "./types";
import {
  addDays,
  addHours,
  applyScoreMultipliers,
  calculateInitialClause,
  DEFAULT_LEAGUE_SETTINGS,
  generateRoundRobinPairs,
  roundScore,
  simulatePlayerStat,
} from "./rules";
import { buildInitialCoaches } from "./coaches";
import mediaManifest from "./media-manifest.json";
import playersCatalog from "./players-catalog.json";

const manifestData = mediaManifest as {
  teamLogos?: Record<string, string | null>;
  playerPhotos?: Record<string, string | null>;
  playerApiIds?: Record<string, number | null>;
};
const TEAM_LOGOS = manifestData.teamLogos ?? {};
const PLAYER_PHOTOS = manifestData.playerPhotos ?? {};
const PLAYER_API_IDS = manifestData.playerApiIds ?? {};

interface CatalogPlayer {
  id: string;
  apiFootballId: number;
  name: string;
  shortName: string;
  teamName: string;
  teamShort: string;
  position: Position;
  marketValue: number;
  totalPoints: number;
  status: "available" | "doubt" | "injured";
}

const CATALOG_PLAYERS = playersCatalog as CatalogPlayer[];

const BASE_SIMULATED_DATE = "2026-10-15T10:00:00.000Z";

function createSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PROFILE_POOL: Omit<Profile, "budget">[] = [
  { id: "u1", username: "Carlos M.", teamName: "Atlético Norte FC", initials: "CM", accentColor: "#14532D", isAdmin: true, playoffLocksRemaining: 0 },
  { id: "u2", username: "Lucía R.", teamName: "Rayo Vallecano Sur", initials: "LR", accentColor: "#1D4ED8", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u3", username: "Javier G.", teamName: "Sporting Clausula", initials: "JG", accentColor: "#B45309", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u4", username: "Marta S.", teamName: "CD Pizarra", initials: "MS", accentColor: "#0F766E", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u5", username: "Diego P.", teamName: "Real Tanteo", initials: "DP", accentColor: "#991B1B", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u6", username: "Elena V.", teamName: "UD Balón Parado", initials: "EV", accentColor: "#4338CA", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u7", username: "Pablo T.", teamName: "CF Contragolpe", initials: "PT", accentColor: "#334155", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u8", username: "Sofía L.", teamName: "Inter del Barrio", initials: "SL", accentColor: "#047857", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u9", username: "Álvaro N.", teamName: "Real Descuento", initials: "AN", accentColor: "#7C2D12", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u10", username: "Clara B.", teamName: "CF Media Punta", initials: "CB", accentColor: "#1E40AF", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u11", username: "Raúl D.", teamName: "Unión Blindaje", initials: "RD", accentColor: "#065F46", isAdmin: false, playoffLocksRemaining: 0 },
  { id: "u12", username: "Nuria F.", teamName: "Deportivo Táctica", initials: "NF", accentColor: "#4C1D95", isAdmin: false, playoffLocksRemaining: 0 },
];

export function buildInitialPlayers(): Player[] {
  return CATALOG_PLAYERS.map((raw, idx) => {
    const pos = raw.position;
    const currentVal = raw.marketValue;
    const totalPts = raw.totalPoints;
    const prevVal = Math.round((currentVal * (idx % 3 === 0 ? 0.96 : 1.02)) / 10_000) * 10_000;
    const j1Val = Math.round((currentVal * (0.9 + ((idx % 5) * 0.03))) / 10_000) * 10_000;
    const j2Val = Math.round(((j1Val + prevVal) / 2) / 10_000) * 10_000;

    const matchesPlayed = raw.status === "injured" ? 1 : 3;
    const minutesPlayed = matchesPlayed * (idx % 4 === 0 ? 78 : 90);
    const goals =
      pos === "FWD"
        ? Math.max(0, Math.min(4, Math.floor((totalPts - 14) / 6)))
        : pos === "MID"
        ? Math.max(0, Math.min(3, Math.floor((totalPts - 16) / 7)))
        : pos === "DEF" && idx % 5 === 0
        ? 1
        : 0;
    const assists =
      pos === "MID" || pos === "FWD"
        ? idx % 3 === 0
          ? 2
          : idx % 2 === 0
          ? 1
          : 0
        : pos === "DEF" && idx % 4 === 0
        ? 1
        : 0;
    const cleanSheets = pos === "GK" || pos === "DEF" ? (idx % 3 === 0 ? 2 : 1) : 0;
    const yellowCards = idx % 4 === 0 ? 1 : idx % 9 === 0 ? 2 : 0;
    const redCards = idx === 27 ? 1 : 0;
    const avgRating = Math.min(8.6, Math.max(5.8, 5.9 + totalPts / 16));
    const lastPoints =
      idx % 17 === 0 ? -1 : idx % 5 === 0 ? 3 : Math.max(2, Math.round(totalPts / 3));

    const playerId = raw.id;
    return {
      id: playerId,
      name: raw.name,
      shortName: raw.shortName,
      teamName: raw.teamName,
      teamShort: raw.teamShort,
      position: pos,
      marketValue: currentVal,
      previousMarketValue: prevVal,
      totalPoints: totalPts,
      lastPoints,
      status: raw.status,
      apiFootballId: raw.apiFootballId ?? PLAYER_API_IDS[playerId] ?? null,
      photoUrl: PLAYER_PHOTOS[playerId] ?? null,
      teamLogoUrl: TEAM_LOGOS[raw.teamShort] ?? null,
      seasonStats: {
        matchesPlayed,
        minutesPlayed,
        goals,
        assists,
        cleanSheets,
        yellowCards,
        redCards,
        ratingSum: Math.round(avgRating * matchesPlayed * 10) / 10,
        bestRoundPoints: Math.max(lastPoints, Math.round(totalPts * 0.45)),
      },
      priceHistory: [
        { round: 1, value: j1Val },
        { round: 2, value: j2Val },
        { round: 3, value: prevVal },
        { round: 4, value: currentVal },
      ],
      ownershipHistory: [],
    };
  });
}

export interface CreateLeagueOptions {
  id: string;
  name: string;
  inviteCode?: string;
  numParticipants?: number;
  startRound?: number;
  withHistory?: boolean;
  settings?: Partial<LeagueSettings>;
}

export function createLeagueState(options: CreateLeagueOptions): LeagueState {
  const settings: LeagueSettings = {
    ...DEFAULT_LEAGUE_SETTINGS,
    ...(options.settings ?? {}),
    captainMultipliers: {
      ...DEFAULT_LEAGUE_SETTINGS.captainMultipliers,
      ...(options.settings?.captainMultipliers ?? {}),
    },
  };

  const count = Math.max(2, Math.min(12, options.numParticipants ?? 8));
  const startRound = Math.max(1, Math.min(35, options.startRound ?? 4));
  const withHistory = options.withHistory ?? false;

  const players = buildInitialPlayers();
  const coaches = buildInitialCoaches();

  const profiles: Profile[] = PROFILE_POOL.slice(0, count).map((base) => ({
    ...base,
    budget: settings.initialBudgetTotal,
  }));

  // Reparto inicial equilibrado (12 jugadores <= initialBudgetTotal; la diferencia va a caja)
  const byPos: Record<Position, Player[]> = {
    GK: players.filter((p) => p.position === "GK").sort((a, b) => a.marketValue - b.marketValue),
    DEF: players.filter((p) => p.position === "DEF").sort((a, b) => a.marketValue - b.marketValue),
    MID: players.filter((p) => p.position === "MID").sort((a, b) => a.marketValue - b.marketValue),
    FWD: players.filter((p) => p.position === "FWD").sort((a, b) => a.marketValue - b.marketValue),
  };

  const rosters: RosterEntry[] = [];
  const assignedIds = new Set<string>();
  const squadCostByUser: Record<string, number> = Object.fromEntries(profiles.map((p) => [p.id, 0]));

  const assignPos = (pos: Position, perUser: number, startersPerUser: number) => {
    const pool = byPos[pos];
    for (let round = 0; round < perUser; round++) {
      const order = round % 2 === 0 ? profiles : [...profiles].reverse();
      for (const prof of order) {
        const remainingSlots = 12 - rosters.filter((r) => r.userId === prof.id).length;
        const budgetLeft = settings.initialBudgetTotal - squadCostByUser[prof.id];
        const maxPrice = Math.max(3_500_000, budgetLeft - Math.max(0, remainingSlots - 1) * 3_500_000);

        const candidate =
          pool.find((p) => !assignedIds.has(p.id) && p.marketValue <= maxPrice) ??
          pool.find((p) => !assignedIds.has(p.id));
        if (!candidate) continue;

        assignedIds.add(candidate.id);
        squadCostByUser[prof.id] += candidate.marketValue;

        const isStarter = round < startersPerUser;
        const secretClause = calculateInitialClause(candidate.marketValue, candidate.marketValue);
        rosters.push({
          id: `r_${options.id}_${prof.id}_${candidate.id}`,
          userId: prof.id,
          playerId: candidate.id,
          isLinedUp: isStarter,
          clauseLockedUntil: null,
          isPlayoffProtected: false,
          secretClause,
        });

        candidate.ownershipHistory.push({
          id: `own_${options.id}_${candidate.id}`,
          userId: prof.id,
          acquiredAtRound: withHistory ? 1 : startRound,
          releasedAtRound: null,
          price: candidate.marketValue,
          method: "initial",
        });
      }
    }
  };

  assignPos("GK", 1, 1);
  assignPos("DEF", 4, 4);
  assignPos("MID", 4, 3);
  assignPos("FWD", 3, 3);

  // Entregar la diferencia hasta initialBudgetTotal como dinero en caja
  for (const prof of profiles) {
    const spent = squadCostByUser[prof.id] ?? 0;
    const diff = settings.initialBudgetTotal - spent;
    prof.budget = Math.max(2_500_000, diff);
  }

  // Formaciones, capitanes y suplentes activos iniciales
  const formations: Record<string, FormationKey> = {};
  const captains: Record<string, string | null> = {};
  const activeBench: Record<string, string | null> = {};
  const pMap = new Map(players.map((p) => [p.id, p]));

  for (const prof of profiles) {
    formations[prof.id] = "4-3-3";
    const myEntries = rosters.filter((r) => r.userId === prof.id);
    const myStarters = myEntries
      .filter((r) => r.isLinedUp)
      .sort((a, b) => (pMap.get(b.playerId)?.marketValue ?? 0) - (pMap.get(a.playerId)?.marketValue ?? 0));
    const myBench = myEntries.filter((r) => !r.isLinedUp);
    captains[prof.id] = myStarters[0]?.playerId ?? null;
    activeBench[prof.id] = myBench[0]?.playerId ?? null;
  }

  // Entrenadores iniciales (si coachesEnabled está ON, asignamos 1 entrenador a los primeros 4 clubs de ejemplo y 3 al mercado)
  const coachRosters: CoachRosterEntry[] = [];
  if (settings.coachesEnabled) {
    profiles.slice(0, Math.min(4, profiles.length)).forEach((prof, idx) => {
      const coach = coaches[idx];
      if (!coach) return;
      coachRosters.push({
        id: `cr_${options.id}_${prof.id}_${coach.id}`,
        userId: prof.id,
        coachId: coach.id,
        clauseLockedUntil: null,
        secretClause: calculateInitialClause(coach.marketValue, coach.marketValue),
      });
      coach.ownershipHistory = [
        {
          id: `cown_${options.id}_${coach.id}`,
          userId: prof.id,
          acquiredAtRound: withHistory ? 1 : startRound,
          releasedAtRound: null,
          price: coach.marketValue,
          method: "initial",
        },
      ];
    });
  }
  const ownedCoachIds = new Set(coachRosters.map((c) => c.coachId));
  const coachMarketIds = coaches
    .filter((c) => !ownedCoachIds.has(c.id))
    .slice(0, 3)
    .map((c) => c.id);

  // Mercado libre diario (10 jugadores)
  const freeAgents = players.filter((p) => !assignedIds.has(p.id));
  const marketListings: MarketListing[] = freeAgents.slice(0, 10).map((p, i) => ({
    id: `ml_${options.id}_${i + 1}`,
    playerId: p.id,
    listedAt: BASE_SIMULATED_DATE,
    expiresAt: addHours(BASE_SIMULATED_DATE, 20),
    basePrice: p.marketValue,
  }));

  // Jornadas y calendario 1v1 (con estadísticas reales por jugador y snapshots en jornadas históricas)
  const userIds = profiles.map((p) => p.id);
  const matchdays: Matchday[] = [];
  const fixtures: H2HFixture[] = [];
  const lineupSnapshots: LeagueState["lineupSnapshots"] = [];
  const cMap = new Map(coaches.map((c) => [c.id, c]));

  const firstRoundToCreate = withHistory ? 1 : startRound;
  for (let round = firstRoundToCreate; round <= startRound; round++) {
    const mdId = `md_${options.id}_${round}`;
    const isFinished = withHistory && round < startRound;
    const statsByPlayer: Matchday["statsByPlayer"] = {};
    const scoreByUser = new Map<string, number>();

    if (isFinished) {
      const rng = createSeededRng(`${options.id}_round_${round}`);
      for (const pl of players) {
        statsByPlayer[pl.id] = simulatePlayerStat(pl, rng);
      }
      for (const prof of profiles) {
        const startersIds = rosters
          .filter((r) => r.userId === prof.id && r.isLinedUp)
          .map((r) => r.playerId);
        const capId = captains[prof.id] ?? null;
        const benchId = activeBench[prof.id] ?? null;
        const coachEntry = coachRosters.find((cr) => cr.userId === prof.id);
        const coachTeamShort = coachEntry ? cMap.get(coachEntry.coachId)?.teamShort ?? null : null;

        lineupSnapshots.push({
          matchdayId: mdId,
          userId: prof.id,
          playerIds: startersIds,
          captainPlayerId: capId,
          activeBenchPlayerId: benchId,
          coachTeamShort,
          hadNegativeBudget: false,
        });

        let total = 0;
        for (const pid of startersIds) {
          const pl = pMap.get(pid);
          const st = statsByPlayer[pid];
          if (!pl || !st) continue;
          total += applyScoreMultipliers(
            st.points,
            {
              position: pl.position,
              isCaptain: capId === pid,
              hasCoachSynergy: Boolean(coachTeamShort && coachTeamShort === pl.teamShort),
              teamWonRealMatch: Boolean(st.teamWonRealMatch),
              isActiveBench: false,
            },
            settings
          );
        }
        if (settings.activeBenchEnabled && benchId) {
          const bPl = pMap.get(benchId);
          const bSt = statsByPlayer[benchId];
          if (bPl && bSt) {
            total += applyScoreMultipliers(
              bSt.points,
              {
                position: bPl.position,
                isCaptain: false,
                hasCoachSynergy: Boolean(coachTeamShort && coachTeamShort === bPl.teamShort),
                teamWonRealMatch: Boolean(bSt.teamWonRealMatch),
                isActiveBench: true,
              },
              settings
            );
          }
        }
        scoreByUser.set(prof.id, roundScore(total, settings.allowDecimals));
      }
    }

    matchdays.push({
      id: mdId,
      roundNumber: round,
      startTime: addDays(BASE_SIMULATED_DATE, (round - startRound) * 7 + 2),
      status: isFinished ? "finished" : "upcoming",
      isPlayoff: false,
      statsByPlayer,
    });

    const pairs = generateRoundRobinPairs(userIds, round);
    pairs.forEach(([home, away], i) => {
      fixtures.push({
        id: `fix_${options.id}_${round}_${i + 1}`,
        matchdayId: mdId,
        roundNumber: round,
        homeUserId: home,
        awayUserId: away,
        homeScore: isFinished ? scoreByUser.get(home) ?? 0 : null,
        awayScore: isFinished ? scoreByUser.get(away) ?? 0 : null,
        stage: "regular",
      });
    });
  }

  // Oferta privada pendiente de ejemplo para u1
  const clauseOffers: ClauseOffer[] = [];
  if (withHistory && profiles.length >= 2) {
    const u1Entry = rosters.find((r) => r.userId === "u1");
    const u1Pl = u1Entry ? pMap.get(u1Entry.playerId) : null;
    if (u1Pl) {
      const amt = Math.round((u1Pl.marketValue * 1.12) / 10_000) * 10_000;
      clauseOffers.push({
        id: `co_${options.id}_1`,
        fromUserId: "u2",
        toUserId: "u1",
        playerId: u1Pl.id,
        offerAmount: amt,
        commissionPaid: Math.round(amt * settings.clauseCommissionRate),
        status: "pending",
        createdAt: addHours(BASE_SIMULATED_DATE, -3),
        expiresAt: addHours(BASE_SIMULATED_DATE, 21),
      });
    }
  }

  const activities: ActivityEvent[] = [
    {
      id: `act_${options.id}_1`,
      timestamp: BASE_SIMULATED_DATE,
      type: "system",
      title: `Liga "${options.name}" lista (Jornada ${startRound})`,
      description: `Reparto inicial equilibrado de ${settings.initialBudgetTotal / 1_000_000}M€ completado para ${count} mánagers.`,
    },
  ];

  const sampleWatchlist = [
    freeAgents[0]?.id,
    rosters.find((r) => r.userId !== "u1")?.playerId,
  ].filter((id): id is string => Boolean(id));

  return {
    id: options.id,
    name: options.name,
    inviteCode:
      options.inviteCode ??
      `CLZ-${String(1000 + (options.name.length * 137 + count * 41) % 8999)}`,
    createdAtRound: startRound,
    settings,
    simulatedDate: BASE_SIMULATED_DATE,
    activeUserId: "u1",
    currentRound: startRound,
    profiles,
    players,
    rosters,
    coaches,
    coachRosters,
    coachMarketIds,
    coachMarketBids: [],
    formations,
    captains,
    activeBench,
    marketListings,
    marketBids: [],
    clauseOffers,
    matchdays,
    fixtures,
    lineupSnapshots,
    activities,
    playoffs: {
      stage: "inactive",
      seeding: [],
      byes: [],
      currentLeg: 1,
      franchiseSelections: {},
      franchiseConfirmed: {},
      draftOrder: [],
      draftRound: 1,
      draftPickIndex: 0,
      draftTargetSquadSize: 11,
      draftPicks: [],
      championUserId: null,
    },
    watchlists: {
      u1: sampleWatchlist,
    },
    coachWatchlists: {
      u1: coachMarketIds[0] ? [coachMarketIds[0]] : [],
    },
  };
}

export function createInitialWorkspaceLeagues(): LeagueState[] {
  const mainLeague = createLeagueState({
    id: "league_main",
    name: "Liga Clausulazo",
    inviteCode: "CLZ-2627",
    numParticipants: 8,
    startRound: 4,
    withHistory: true,
    settings: DEFAULT_LEAGUE_SETTINGS,
  });

  const secondaryLeague = createLeagueState({
    id: "league_classic",
    name: "Peña de los Viernes (7J + Byes)",
    inviteCode: "CLZ-7BYE",
    numParticipants: 7,
    startRound: 4,
    withHistory: true,
    settings: {
      ...DEFAULT_LEAGUE_SETTINGS,
      coachesEnabled: false,
      activeBenchEnabled: false,
      allowDecimals: false,
      clauseCommissionRate: 0.03,
      sellerCompensationRate: 0.01,
    },
  });

  return [mainLeague, secondaryLeague];
}

export function createInitialLeagueState(): LeagueState {
  return createInitialWorkspaceLeagues()[0];
}
