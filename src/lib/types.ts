export type Position = "GK" | "DEF" | "MID" | "FWD";

export type FormationKey = "4-3-3" | "4-4-2" | "3-4-3" | "3-5-2" | "4-5-1" | "5-3-2";

export interface LeagueSettings {
  // 1. Comisiones y Cláusulas Privadas
  clauseCommissionRate: number; // Por defecto 0.02 (2%) [0..0.10]
  sellerCompensationRate: number; // Por defecto 0.005 (0.5%) [0..0.10]
  clauseRaiseCostRatio: number; // Por defecto 0.5 (pagar 0.5€ sube 1€) [0.25..1.0]
  clauseLockDays: number; // Por defecto 7 días [0..14]

  // 2. Economía y Plantilla
  initialBudgetTotal: number; // Por defecto 50_000_000 (20M..100M)
  minSquadSize: number; // Por defecto 12 [11..25]
  marketDailyPlayersCount: number; // Por defecto 10 [4..25] jugadores libres diarios
  marketDailyCoachesCount: number; // Por defecto 3 [1..6] entrenadores libres por mercado
  marketRefreshesPerDay: 1 | 2 | 3 | 4; // Mercados al día (1=24h, 2=12h, 3=8h, 4=6h)
  maxSameClubInLineup: number; // Por defecto 3 [1..11]
  prizePerPoint: number; // Por defecto 100_000 [0..500_000]
  prizeH2HWin: number; // Por defecto 1_000_000 [0..5_000_000]

  // 3. Multiplicadores de Capitán por posición
  captainMultipliers: Record<Position, number>; // GK: 2.0, DEF: 1.75, MID: 1.5, FWD: 1.2

  // 4. Módulos ON / OFF
  activeBenchEnabled: boolean; // Suplente activo al 80%
  coachesEnabled: boolean; // Entrenadores (+20% sinergia club)
  captainsEnabled: boolean; // Capitanes por posición
  victoryBonusEnabled: boolean; // +20% por victoria real del club
  allowNegativeMultipliers: boolean; // Si los multiplicadores afectan a puntos negativos
  allowDecimals: boolean; // 1 decimal vs enteros redondeados
  playoffsEnabled: boolean; // Playoffs ida y vuelta + Franquicias + Draft vs Liga 38J
  playoffClausesEnabled: boolean; // Permitir clausulazos entre rondas de Playoffs (con Candados)
}

export interface Coach {
  id: string;
  apiFootballId?: number | null;
  name: string;
  teamName: string;
  teamShort: string;
  photoUrl?: string | null;
  teamLogoUrl?: string | null;
  marketValue: number;
  ownershipHistory?: OwnershipRecord[];
}

export interface CoachMarketBid {
  id: string;
  coachId: string;
  userId: string;
  amount: number;
  createdAt: string;
}

export interface CoachRosterEntry {
  id: string;
  userId: string;
  coachId: string;
  clauseLockedUntil: string | null;
  secretClause: number;
}
export interface Profile {
  id: string;
  username: string;
  teamName: string;
  initials: string;
  accentColor: string;
  budget: number;
  isAdmin: boolean;
  playoffLocksRemaining: number;
}

export interface PlayerSeasonStats {
  matchesPlayed: number;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  yellowCards: number;
  redCards: number;
  ratingSum: number;
  bestRoundPoints: number;
}

export interface PricePoint {
  round: number;
  value: number;
}

export interface OwnershipRecord {
  id: string;
  userId: string;
  acquiredAtRound: number;
  releasedAtRound: number | null;
  price: number;
  method: "initial" | "market" | "clausulazo" | "offer" | "draft";
}

export interface Player {
  id: string;
  name: string;
  shortName: string;
  teamName: string;
  teamShort: string;
  position: Position;
  marketValue: number;
  previousMarketValue: number;
  totalPoints: number;
  lastPoints: number;
  status: "available" | "doubt" | "injured";
  apiFootballId?: number | null;
  photoUrl?: string | null;
  teamLogoUrl?: string | null;
  seasonStats: PlayerSeasonStats;
  priceHistory: PricePoint[];
  ownershipHistory: OwnershipRecord[];
}

export interface RosterEntry {
  id: string;
  userId: string;
  playerId: string;
  isLinedUp: boolean;
  clauseLockedUntil: string | null; // ISO date string
  isPlayoffProtected: boolean;
  secretClause: number; // Never rendered for rival teams
  isListedForSale?: boolean;
  askingPrice?: number | null;
  listedForSaleAt?: string | null;
  computerOfferAmount?: number | null;
}

export interface MarketListing {
  id: string;
  playerId: string;
  listedAt: string;
  expiresAt: string;
  basePrice: number;
}

export interface MarketBid {
  id: string;
  listingId: string;
  userId: string;
  amount: number;
  createdAt: string;
}

export type ClauseOfferStatus = "pending" | "accepted" | "rejected" | "executed_clause" | "expired";

export interface ClauseOffer {
  id: string;
  targetType?: "player" | "coach";
  fromUserId: string;
  toUserId: string;
  playerId: string; // playerId o coachId según targetType
  offerAmount: number;
  commissionPaid: number;
  status: ClauseOfferStatus;
  createdAt: string;
  expiresAt: string;
}

export interface PlayerMatchStat {
  playerId: string;
  minutesPlayed: number;
  rating: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCard: boolean;
  doubleYellowCard?: boolean;
  redCard: boolean;
  ownGoal: boolean;
  teamWonRealMatch?: boolean;
  points: number;
}

export type MatchdayStatus = "upcoming" | "live" | "finished";

export interface Matchday {
  id: string;
  roundNumber: number;
  startTime: string;
  status: MatchdayStatus;
  isPlayoff: boolean;
  statsByPlayer: Record<string, PlayerMatchStat>;
}

export type FixtureStage = "regular" | "quarterfinal" | "semifinal" | "final";

export interface H2HFixture {
  id: string;
  matchdayId: string;
  roundNumber: number;
  homeUserId: string;
  awayUserId: string;
  homeScore: number | null;
  awayScore: number | null;
  stage: FixtureStage;
  leg?: 1 | 2;
  tieId?: string;
}

export interface LineupSnapshot {
  matchdayId: string;
  userId: string;
  playerIds: string[];
  captainPlayerId?: string | null;
  activeBenchPlayerId?: string | null;
  coachTeamShort?: string | null;
  hadNegativeBudget: boolean;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  type: "clausulazo" | "offer" | "market" | "matchday" | "clause_up" | "playoffs" | "system";
  title: string;
  description: string;
  amount?: number;
}

export type PlayoffStage = "inactive" | "franchise" | "draft" | "quarterfinal" | "semifinal" | "final" | "champion";

export interface DraftPick {
  pickNumber: number;
  round: number;
  userId: string;
  playerId: string;
  isAutoPick?: boolean;
}

export interface PlayoffState {
  stage: PlayoffStage;
  seeding: string[]; // userIds ordered 1st..Nth at end of regular season
  byes: string[]; // userIds exentos de la primera ronda eliminatoria
  currentLeg: 1 | 2;
  franchiseSelections: Record<string, string[]>; // userId -> playerIds kept
  franchiseConfirmed: Record<string, boolean>;
  draftOrder: string[]; // userIds for current draft
  draftRound: number;
  draftPickIndex: number; // 0-based overall pick index
  draftTargetSquadSize: number;
  draftPicks: DraftPick[];
  turnExpiresAt?: string | null;
  championUserId: string | null;
}

export interface StandingsRow {
  userId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  leaguePoints: number;
  fantasyPoints: number;
  squadValue: number;
}

export interface LeagueState {
  id: string;
  name: string;
  inviteCode: string;
  createdAtRound: number;
  settings: LeagueSettings;
  simulatedDate: string; // ISO string representing current sandbox clock
  activeUserId: string;
  currentRound: number;
  profiles: Profile[];
  players: Player[];
  rosters: RosterEntry[];
  coaches: Coach[];
  coachRosters: CoachRosterEntry[];
  coachMarketIds: string[]; // Entrenadores disponibles hoy en el mercado
  coachMarketBids: CoachMarketBid[]; // Pujas ocultas por entrenadores libres
  formations: Record<string, FormationKey>;
  captains: Record<string, string | null>; // userId -> playerId titular
  activeBench: Record<string, string | null>; // userId -> playerId suplente activo (80%)
  marketListings: MarketListing[];
  marketBids: MarketBid[];
  clauseOffers: ClauseOffer[];
  matchdays: Matchday[];
  fixtures: H2HFixture[];
  lineupSnapshots: LineupSnapshot[];
  activities: ActivityEvent[];
  playoffs: PlayoffState;
  watchlists: Record<string, string[]>;
  coachWatchlists: Record<string, string[]>;
}
