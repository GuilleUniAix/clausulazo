import {
  FormationKey,
  H2HFixture,
  LeagueSettings,
  Player,
  PlayerMatchStat,
  Position,
  Profile,
  RosterEntry,
  StandingsRow,
} from "./types";

export const DEFAULT_LEAGUE_SETTINGS: LeagueSettings = {
  clauseCommissionRate: 0.02, // 2% por defecto
  sellerCompensationRate: 0.005, // 0.5% por defecto
  clauseRaiseCostRatio: 0.5, // ratio 1:2 (0.5€ sube 1€)
  clauseLockDays: 7,
  initialBudgetTotal: 50_000_000, // 50M€ equilibrado (plantilla 25-35M + resto en caja)
  minSquadSize: 12,
  marketDailyPlayersCount: 10,
  marketDailyCoachesCount: 3,
  marketRefreshesPerDay: 1,
  maxSameClubInLineup: 3,
  prizePerPoint: 100_000,
  prizeH2HWin: 1_000_000,
  captainMultipliers: {
    GK: 2.0,
    DEF: 1.75,
    MID: 1.5,
    FWD: 1.2,
  },
  activeBenchEnabled: true,
  coachesEnabled: true,
  captainsEnabled: true,
  victoryBonusEnabled: true,
  allowNegativeMultipliers: false,
  allowDecimals: true,
  playoffsEnabled: true,
  playoffClausesEnabled: true,
};

export const FORMATIONS: Record<FormationKey, { DEF: number; MID: number; FWD: number }> = {
  "4-3-3": { DEF: 4, MID: 3, FWD: 3 },
  "4-4-2": { DEF: 4, MID: 4, FWD: 2 },
  "3-4-3": { DEF: 3, MID: 4, FWD: 3 },
  "3-5-2": { DEF: 3, MID: 5, FWD: 2 },
  "4-5-1": { DEF: 4, MID: 5, FWD: 1 },
  "5-3-2": { DEF: 5, MID: 3, FWD: 2 },
};

export const MIN_MARKET_VALUE = 500_000;

export function getMarketRefreshSchedule(perDay: number): {
  intervalHours: number;
  hoursLabel: string;
} {
  switch (perDay) {
    case 2:
      return { intervalHours: 12, hoursLabel: "06:00 · 18:00 (cada 12h)" };
    case 3:
      return { intervalHours: 8, hoursLabel: "06:00 · 14:00 · 22:00 (cada 8h)" };
    case 4:
      return { intervalHours: 6, hoursLabel: "00:00 · 06:00 · 12:00 · 18:00 (cada 6h)" };
    default:
      return { intervalHours: 24, hoursLabel: "06:00 (cada 24h)" };
  }
}
export const CLAUSE_COMMISSION_RATE = 0.02;
export const CLAUSE_RAISE_COST_RATIO = 0.5;
export const CLAUSE_LOCK_DAYS = 7;
export const PRIZE_PER_POINT = 100_000;
export const PRIZE_H2H_WIN = 1_000_000;

export function roundScore(val: number, allowDecimals: boolean): number {
  if (allowDecimals) {
    return Math.round(val * 10) / 10;
  }
  return Math.round(val);
}

export function formatFantasyScore(val: number | null, allowDecimals: boolean): string {
  if (val === null) return "—";
  if (allowDecimals) {
    return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(".", ",");
  }
  return String(Math.round(val));
}

/**
 * Aplica los multiplicadores stackeables (sin tope de puntos):
 * - Capitán por posición (GK 2x, DEF 1.75x, MID 1.5x, FWD 1.2x)
 * - Sinergia de entrenador (+20% si mismo club real)
 * - Bonus por victoria real (+20% si el club real ganó)
 * - Suplente activo (80%)
 */
export function applyScoreMultipliers(
  basePoints: number,
  options: {
    position: Position;
    isCaptain: boolean;
    hasCoachSynergy: boolean;
    teamWonRealMatch: boolean;
    isActiveBench: boolean;
  },
  settings: LeagueSettings
): number {
  let mult = 1;

  if (options.isActiveBench && settings.activeBenchEnabled) {
    mult *= 0.8;
  }
  if (options.isCaptain && settings.captainsEnabled) {
    mult *= settings.captainMultipliers[options.position] ?? 1;
  }
  if (options.hasCoachSynergy && settings.coachesEnabled) {
    mult *= 1.2;
  }
  if (options.teamWonRealMatch && settings.victoryBonusEnabled) {
    mult *= 1.2;
  }

  if (basePoints < 0 && !settings.allowNegativeMultipliers) {
    return roundScore(basePoints, settings.allowDecimals);
  }

  return roundScore(basePoints * mult, settings.allowDecimals);
}

export interface PlayoffStructure {
  enabled: boolean;
  rounds: number; // ej. 2 (Semis + Final) o 3 (Cuartos + Semis + Final)
  totalMatchdays: number; // 2 jornadas por ronda (ida y vuelta)
  startRound: number; // ej. J33 para 3 rondas (6 jornadas: J33-J38), J35 para 2 rondas (J35-J38)
  regularSeasonEndRound: number;
  firstStage: "quarterfinal" | "semifinal" | "final";
  byesCount: number; // ej. 7 jugadores -> 1 Bye; 6 jugadores -> 2 Byes
  bracketSize: number; // 4 o 8
}

/**
 * Calcula dinámicamente los Playoffs a ida y vuelta (2 jornadas por ronda) y Byes.
 */
export function calculatePlayoffStructure(
  numParticipants: number,
  playoffsEnabled: boolean
): PlayoffStructure {
  if (!playoffsEnabled || numParticipants < 2) {
    return {
      enabled: false,
      rounds: 0,
      totalMatchdays: 0,
      startRound: 39,
      regularSeasonEndRound: 38,
      firstStage: "final",
      byesCount: 0,
      bracketSize: 0,
    };
  }

  const bracketSize = numParticipants <= 2 ? 2 : numParticipants <= 4 ? 4 : 8;
  const rounds = bracketSize === 2 ? 1 : bracketSize === 4 ? 2 : 3;
  const totalMatchdays = rounds * 2; // Ida y vuelta
  const startRound = 38 - totalMatchdays + 1;
  const regularSeasonEndRound = startRound - 1;
  const byesCount = Math.max(0, bracketSize - Math.min(numParticipants, bracketSize));
  const firstStage =
    rounds === 3 ? "quarterfinal" : rounds === 2 ? "semifinal" : "final";

  return {
    enabled: true,
    rounds,
    totalMatchdays,
    startRound,
    regularSeasonEndRound,
    firstStage,
    byesCount,
    bracketSize,
  };
}

/**
 * Regla de clausulazos en Playoffs:
 * - Durante Franquicias y Draft: pausados.
 * - Durante la 1ª eliminatoria tras el Draft: plantillas blindadas (se puede fichar libres en mercado, pero no clausular).
 * - Al acabar la 1ª eliminatoria: vuelve el sistema normal de clausulazos (si playoffClausesEnabled está ON).
 */
export function getPlayoffClauseBlockReason(
  playoffStage: string,
  numParticipants: number,
  settings: LeagueSettings
): string | null {
  if (playoffStage === "inactive") return null;
  if (playoffStage === "franchise" || playoffStage === "draft") {
    return "Clausulazos pausados durante Franquicias y Draft.";
  }
  if (playoffStage === "champion") {
    return "Temporada finalizada.";
  }
  const structure = calculatePlayoffStructure(numParticipants, settings.playoffsEnabled);
  if (playoffStage === structure.firstStage) {
    return "Plantillas del Draft blindadas durante la 1ª eliminatoria. Puedes fichar agentes libres en el mercado, pero los clausulazos se reactivan al terminar esta ronda.";
  }
  if (!settings.playoffClausesEnabled) {
    return "Los clausulazos están desactivados durante los Playoffs en la configuración de esta liga.";
  }
  return null;
}

/**
 * Sistema de Puntuación por Jornada (Escala Sofascore 0.2 = 1 punto desde 6.0):
 * - Base: (rating - 6.0) / 0.2 sin límite superior
 * - Goles: DEL +3, MED +4, DEF/POR +5
 * - Roja directa: -6 | Doble amarilla: -3
 * - Resto (amarilla simple, asistencias, portería a cero): sin suma ni penalización extra
 */
export function calculateMatchdayPoints(
  position: Position,
  stat: Omit<PlayerMatchStat, "playerId" | "points">
): number {
  if (stat.minutesPlayed <= 0) return 0;

  const base = Math.round((stat.rating - 6.0) * 5);

  let goalBonus = 0;
  if (stat.goals > 0) {
    if (position === "FWD") goalBonus = stat.goals * 3;
    else if (position === "MID") goalBonus = stat.goals * 4;
    else goalBonus = stat.goals * 5; // DEF o GK
  }

  const cardPenalty = stat.doubleYellowCard ? -3 : stat.redCard ? -6 : 0;

  return base + goalBonus + cardPenalty;
}

/**
 * Variación DIARIA de Valor de Mercado (estilo Mister Fantasy, ejecutada a las 06:00 AM):
 * Combina rendimiento reciente (`lastPoints`) + demanda real en el mercado (`demandScore`:
 * pujas activas y fichajes recientes) con acotación diaria saludable de [-3.0%, +3.5%]
 * y amortiguación natural en valores muy altos para evitar inflación descontrolada.
 */
export function calculateDailyMarketValue(
  currentValue: number,
  lastPoints: number,
  demandScore = 0
): number {
  // Momentum por rendimiento reciente (neutro en ~4 pts)
  const formPct = ((lastPoints - 4) / 10) * 0.015;
  // Impulso por oferta y demanda real (cada puja/fichaje suma ~+0.8%, sin pujas en escaparate -0.5%)
  const demandPct = demandScore * 0.008;
  // Amortiguación suave para evitar inflación infinita en jugadores > 35M€
  const damping = currentValue > 35_000_000 && formPct + demandPct > 0 ? 0.65 : 1;
  const rawPct = (formPct + demandPct) * damping;
  const clampedPct = Math.max(-0.03, Math.min(0.035, rawPct));
  const rawNext = currentValue * (1 + clampedPct);
  const rounded = Math.round(rawNext / 10_000) * 10_000;
  return Math.max(MIN_MARKET_VALUE, rounded);
}

/**
 * Sección 4.3: Algoritmo de Valor de Mercado
 * Nuevo_Valor = Valor_Actual * (1 + clamp((Puntos_Jornada - 4) * 0.02, -0.15, 0.15))
 */
export function calculateNewMarketValue(currentValue: number, matchdayPoints: number): number {
  const rawPct = (matchdayPoints - 4) * 0.02;
  const clampedPct = Math.max(-0.15, Math.min(0.15, rawPct));
  const rawNext = currentValue * (1 + clampedPct);
  const rounded = Math.round(rawNext / 10_000) * 10_000;
  return Math.max(MIN_MARKET_VALUE, rounded);
}

/**
 * Sección 4.4: Cláusula inicial al fichar del mercado libre o tras traspaso
 */
export function calculateInitialClause(purchasePrice: number, marketValue: number): number {
  const base = Math.max(purchasePrice, marketValue) * 1.25;
  return Math.round(base / 10_000) * 10_000;
}

export function calculateClauseCommission(
  bidAmount: number,
  rate = CLAUSE_COMMISSION_RATE
): number {
  return Math.round(bidAmount * rate);
}

export function calculateSellerCompensation(
  bidAmount: number,
  marketValue: number,
  rate = 0.005
): number {
  const base = Math.max(bidAmount, marketValue);
  return Math.round(base * rate);
}

export function calculateClauseRaiseCost(
  increaseAmount: number,
  ratio = CLAUSE_RAISE_COST_RATIO
): number {
  return Math.round(increaseAmount * ratio);
}

export function isClauseLocked(entry: RosterEntry, nowIso: string): boolean {
  if (entry.isPlayoffProtected) return true;
  if (!entry.clauseLockedUntil) return false;
  return new Date(entry.clauseLockedUntil).getTime() > new Date(nowIso).getTime();
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function addHours(iso: string, hours: number): string {
  const d = new Date(iso);
  d.setHours(d.getHours() + hours);
  return d.toISOString();
}

/**
 * Genera calendario Round-Robin para N usuarios (par o impar; si es impar añade descanso).
 */
export function generateRoundRobinPairs(userIds: string[], roundNumber: number): [string, string][] {
  const list = userIds.length % 2 === 0 ? [...userIds] : [...userIds, "__BYE__"];
  const n = list.length;
  if (n < 2) return [];
  const fixed = list[0];
  const rotating = list.slice(1);
  const shift = (roundNumber - 1) % (n - 1);

  const rotated = [...rotating.slice(shift), ...rotating.slice(0, shift)];
  const full = [fixed, ...rotated];

  const pairs: [string, string][] = [];
  for (let i = 0; i < n / 2; i++) {
    const home = full[i];
    const away = full[n - 1 - i];
    if (home === "__BYE__" || away === "__BYE__") continue;
    if ((roundNumber + i) % 2 === 0) {
      pairs.push([home, away]);
    } else {
      pairs.push([away, home]);
    }
  }
  return pairs;
}

/**
 * Calcula clasificación general según Sección 4.5:
 * 1º Puntos de liga (3/1/0), 2º Puntos fantasy totales, 3º Enfrentamiento directo.
 */
export function computeStandings(
  profiles: Profile[],
  fixtures: H2HFixture[],
  rosters: RosterEntry[],
  players: Player[]
): StandingsRow[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const rows = new Map<string, StandingsRow>();

  for (const p of profiles) {
    const squadValue = rosters
      .filter((r) => r.userId === p.id)
      .reduce((sum, r) => sum + (playerMap.get(r.playerId)?.marketValue ?? 0), 0);

    rows.set(p.id, {
      userId: p.id,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      leaguePoints: 0,
      fantasyPoints: 0,
      squadValue,
    });
  }

  const regularFinished = fixtures.filter(
    (f) => f.stage === "regular" && f.homeScore !== null && f.awayScore !== null
  );

  for (const f of regularFinished) {
    const home = rows.get(f.homeUserId);
    const away = rows.get(f.awayUserId);
    if (!home || !away || f.homeScore === null || f.awayScore === null) continue;

    home.played += 1;
    away.played += 1;
    home.fantasyPoints = Math.round((home.fantasyPoints + f.homeScore) * 10) / 10;
    away.fantasyPoints = Math.round((away.fantasyPoints + f.awayScore) * 10) / 10;

    if (f.homeScore > f.awayScore) {
      home.wins += 1;
      home.leaguePoints += 3;
      away.losses += 1;
    } else if (f.awayScore > f.homeScore) {
      away.wins += 1;
      away.leaguePoints += 3;
      home.losses += 1;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.leaguePoints += 1;
      away.leaguePoints += 1;
    }
  }

  const h2hDiff = (userA: string, userB: string): number => {
    let ptsA = 0;
    let ptsB = 0;
    for (const f of regularFinished) {
      if (f.homeScore === null || f.awayScore === null) continue;
      if (f.homeUserId === userA && f.awayUserId === userB) {
        if (f.homeScore > f.awayScore) ptsA += 3;
        else if (f.awayScore > f.homeScore) ptsB += 3;
        else {
          ptsA += 1;
          ptsB += 1;
        }
      } else if (f.homeUserId === userB && f.awayUserId === userA) {
        if (f.homeScore > f.awayScore) ptsB += 3;
        else if (f.awayScore > f.homeScore) ptsA += 3;
        else {
          ptsA += 1;
          ptsB += 1;
        }
      }
    }
    return ptsB - ptsA;
  };

  return Array.from(rows.values()).sort((a, b) => {
    if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
    if (b.fantasyPoints !== a.fantasyPoints) return b.fantasyPoints - a.fantasyPoints;
    const h2h = h2hDiff(a.userId, b.userId);
    if (h2h !== 0) return h2h;
    return b.squadValue - a.squadValue;
  });
}

/**
 * Orden del Draft (Sección 4.6):
 * Rondas 1 y 2: Lineal (1º -> 8º).
 * Ronda 3+: Serpiente (ronda impar: 8º -> 1º; ronda par: 1º -> 8º).
 */
export function getDraftPickerForPick(seeding: string[], pickIndex: number): {
  round: number;
  userId: string;
} {
  const n = seeding.length;
  const round = Math.floor(pickIndex / n) + 1;
  const indexInRound = pickIndex % n;

  if (round <= 2) {
    return { round, userId: seeding[indexInRound] };
  }
  // Ronda 3 empieza invertida (el último elige primero, y tras el último de R2 elige dos veces seguidas)
  const isReversed = round % 2 === 1;
  const pos = isReversed ? n - 1 - indexInRound : indexInRound;
  return { round, userId: seeding[pos] };
}

export function getFranchiseSlotsForSeed(seedIndex0: number): number {
  if (seedIndex0 <= 1) return 2; // 1º y 2º: 2 jugadores
  if (seedIndex0 <= 3) return 1; // 3º y 4º: 1 jugador
  return 0; // 5º al 8º: 0
}

export function getPlayoffLocksForSeed(seedIndex0: number): number {
  if (seedIndex0 === 0) return 2; // 1º: 2 candados
  if (seedIndex0 === 1) return 1; // 2º: 1 candado
  return 0;
}

/**
 * Genera estadísticas simuladas realistas para un jugador en una jornada.
 * Acepta un generador `rng` opcional para simulación determinista en SSR/hidratación.
 */
export function simulatePlayerStat(
  player: Player,
  rng: () => number = Math.random
): PlayerMatchStat {
  if (player.status === "injured") {
    return {
      playerId: player.id,
      minutesPlayed: 0,
      rating: 0,
      goals: 0,
      assists: 0,
      cleanSheet: false,
      yellowCard: false,
      redCard: false,
      ownGoal: false,
      teamWonRealMatch: false,
      points: 0,
    };
  }

  const playedChance = player.status === "doubt" ? 0.65 : 0.94;
  if (rng() > playedChance) {
    return {
      playerId: player.id,
      minutesPlayed: 0,
      rating: 0,
      goals: 0,
      assists: 0,
      cleanSheet: false,
      yellowCard: false,
      redCard: false,
      ownGoal: false,
      teamWonRealMatch: false,
      points: 0,
    };
  }

  const minutesPlayed = rng() < 0.78 ? 90 : Math.floor(20 + rng() * 65);
  const qualityBias = Math.min(0.6, player.marketValue / 35_000_000);
  const rawRating = 5.4 + rng() * 3.1 + qualityBias;
  const rating = Math.round(Math.min(9.6, rawRating) * 10) / 10;

  let goalProb = 0.01;
  let assistProb = 0.02;
  if (player.position === "DEF") {
    goalProb = 0.07;
    assistProb = 0.1;
  } else if (player.position === "MID") {
    goalProb = 0.17;
    assistProb = 0.22;
  } else if (player.position === "FWD") {
    goalProb = 0.34;
    assistProb = 0.18;
  }

  let goals = 0;
  if (rng() < goalProb) {
    goals = rng() < 0.22 ? 2 : 1;
  }
  const assists = rng() < assistProb ? 1 : 0;
  const cleanSheet =
    (player.position === "GK" || player.position === "DEF") && minutesPlayed >= 60 && rng() < 0.36;
  const yellowCard = rng() < 0.16;
  const redCard = !yellowCard && rng() < 0.015;
  const ownGoal = player.position === "DEF" && rng() < 0.012;

  const baseStat = {
    minutesPlayed,
    rating,
    goals,
    assists,
    cleanSheet,
    yellowCard,
    redCard,
    ownGoal,
  };

  return {
    playerId: player.id,
    ...baseStat,
    teamWonRealMatch: rng() < 0.42,
    points: calculateMatchdayPoints(player.position, baseStat),
  };
}
