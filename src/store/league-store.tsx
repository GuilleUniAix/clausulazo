"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityEvent,
  ClauseOffer,
  Coach,
  DraftPick,
  FormationKey,
  H2HFixture,
  LeagueSettings,
  LeagueState,
  LineupSnapshot,
  MarketListing,
  Matchday,
  Player,
  PlayerMatchStat,
  Position,
  RosterEntry,
  StandingsRow,
} from "@/lib/types";
import {
  createInitialWorkspaceLeagues,
  CreateLeagueOptions,
  createLeagueState,
} from "@/lib/mock-data";
import { buildInitialCoaches } from "@/lib/coaches";
import mediaManifest from "@/lib/media-manifest.json";
import playersCatalog from "@/lib/players-catalog.json";

const CATALOG_POS_MAP = new Map(
  (playersCatalog as { id: string; position: Position }[]).map((p) => [p.id, p.position])
);
import {
  addDays,
  addHours,
  applyScoreMultipliers,
  calculateClauseCommission,
  calculateClauseRaiseCost,
  calculateInitialClause,
  calculateNewMarketValue,
  calculatePlayoffStructure,
  calculateSellerCompensation,
  computeStandings,
  FORMATIONS,
  generateRoundRobinPairs,
  getDraftPickerForPick,
  getFranchiseSlotsForSeed,
  getPlayoffClauseBlockReason,
  getPlayoffLocksForSeed,
  isClauseLocked,
  roundScore,
  simulatePlayerStat,
} from "@/lib/rules";
import { formatEuros } from "@/lib/format";
import {
  loadRealLeagueStateAction,
  updateRealLeagueSettingsAction,
} from "@/app/actions/league-loader";
import {
  acceptComputerOfferAction,
  raiseClauseAction,
  releaseCoachAction,
  sellPlayerAction,
  setActiveBenchAction,
  setCaptainAction,
  toggleLineupPlayerAction,
  toggleListPlayerForSaleAction,
  updateFormationAction,
} from "@/app/actions/squad";
import {
  attemptClausulazoAction,
  cancelCoachMarketBidAction,
  cancelMarketBidAction,
  placeCoachMarketBidAction,
  placeMarketBidAction,
  respondToOfferAction,
  sendSaleOfferAction,
  toggleWatchlistAction,
} from "@/app/actions/market";
import {
  autoPickCurrentTurnAction,
  confirmFranchiseSelectionAction,
  makeDraftPickAction,
  startDraftPhaseAction,
  startPlayoffsAction,
  toggleFranchisePlayerAction,
  togglePlayoffLockAction,
} from "@/app/actions/playoffs";

const STORAGE_KEY = "clausulazo_multi_league_v2";

const manifestData = mediaManifest as {
  teamLogos?: Record<string, string | null>;
  playerPhotos?: Record<string, string | null>;
  playerApiIds?: Record<string, number | null>;
};
const TEAM_LOGOS = manifestData.teamLogos ?? {};
const PLAYER_PHOTOS = manifestData.playerPhotos ?? {};
const PLAYER_API_IDS = manifestData.playerApiIds ?? {};

export interface ClausulazoResult {
  ok: boolean;
  outcome?: "executed" | "offer";
  commission?: number;
  compensation?: number;
  message: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

interface WorkspaceData {
  activeLeagueId: string;
  leagues: LeagueState[];
}

interface LeagueContextValue {
  leagues: LeagueState[];
  activeLeagueId: string;
  state: LeagueState;
  mode: "supabase" | "demo";
  supabaseAuthenticated: boolean;
  supabaseCatalog: { connected: boolean; playersCount: number; coachesCount: number };
  refreshFromSupabase: (requestedLeagueId?: string) => Promise<void>;
  activeUser: LeagueState["profiles"][number];
  standings: StandingsRow[];
  playerMap: Map<string, Player>;
  coachMap: Map<string, Coach>;
  profileMap: Map<string, LeagueState["profiles"][number]>;
  // Multi-league & Settings
  switchLeague: (leagueId: string) => void;
  joinLeagueByCode: (inviteCode: string) => ActionResult;
  createLeague: (opts: Omit<CreateLeagueOptions, "id">) => LeagueState;
  updateLeagueSettings: (partial: Partial<LeagueSettings>) => ActionResult;
  // God Mode & Sandbox
  setActiveUser: (userId: string) => void;
  resetSandbox: () => void;
  simulateDailyMarketUpdate: () => ActionResult;
  simulateStartMatchday: () => ActionResult;
  simulateEndMatchday: () => ActionResult;
  jumpToPlayoffs: () => ActionResult;
  // Squad, Captain, Active Bench, Coaches & Clauses
  setFormation: (formation: FormationKey) => ActionResult;
  toggleLineupPlayer: (playerId: string) => ActionResult;
  setCaptain: (playerId: string) => ActionResult;
  setActiveBench: (playerId: string | null) => ActionResult;
  raiseClause: (playerId: string, increaseAmount: number) => ActionResult;
  sellPlayerToMarket: (playerId: string) => ActionResult;
  toggleListPlayerForSale: (playerId: string, askingPrice?: number) => ActionResult;
  acceptComputerOffer: (playerId: string) => ActionResult;
  sendSaleOffer: (playerId: string, amount: number) => ActionResult;
  togglePlayoffLock: (playerId: string) => ActionResult;
  // Coaches
  placeCoachMarketBid: (coachId: string, amount: number) => ActionResult;
  cancelCoachMarketBid: (coachId: string) => void;
  releaseCoach: () => ActionResult;
  raiseCoachClause: (coachId: string, increaseAmount: number) => ActionResult;
  attemptCoachClausulazo: (coachId: string, bidAmount: number) => Promise<ClausulazoResult>;
  // Market
  placeMarketBid: (listingId: string, amount: number) => ActionResult;
  cancelMarketBid: (listingId: string) => void;
  // Clausulazos & Offers
  attemptClausulazo: (playerId: string, bidAmount: number) => Promise<ClausulazoResult>;
  respondToOffer: (offerId: string, accept: boolean) => ActionResult;
  // Playoffs & Draft
  toggleFranchisePlayer: (userId: string, playerId: string) => ActionResult;
  confirmFranchiseSelection: (userId: string) => void;
  startDraftPhase: () => ActionResult;
  makeDraftPick: (playerId: string) => ActionResult;
  autoPickCurrentTurn: () => ActionResult;
  autoCompleteDraft: () => ActionResult;
  // Watchlist
  toggleWatchlist: (playerId: string) => boolean;
  toggleCoachWatchlist: (coachId: string) => boolean;
}

const LeagueContext = createContext<LeagueContextValue | null>(null);

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function recordOwnershipTransfer(
  players: Player[],
  playerId: string,
  newUserId: string | null,
  round: number,
  price: number,
  method: "initial" | "market" | "clausulazo" | "offer" | "draft"
): Player[] {
  return players.map((pl) => {
    if (pl.id !== playerId) return pl;
    const closedHistory = pl.ownershipHistory.map((h) =>
      h.releasedAtRound === null ? { ...h, releasedAtRound: round } : h
    );
    if (!newUserId) {
      return { ...pl, ownershipHistory: closedHistory };
    }
    return {
      ...pl,
      ownershipHistory: [
        ...closedHistory,
        {
          id: uid("own"),
          userId: newUserId,
          acquiredAtRound: round,
          releasedAtRound: null,
          price,
          method,
        },
      ],
    };
  });
}

function autoAssignValidLineup(
  userRoster: RosterEntry[],
  playerMap: Map<string, Player>,
  formation: FormationKey,
  maxSameClub: number
): Set<string> {
  const limits = FORMATIONS[formation];
  const byPos: Record<Position, RosterEntry[]> = { GK: [], DEF: [], MID: [], FWD: [] };

  for (const r of userRoster) {
    const p = playerMap.get(r.playerId);
    if (p) byPos[p.position].push(r);
  }

  const sortFn = (a: RosterEntry, b: RosterEntry) => {
    if (a.isLinedUp !== b.isLinedUp) return a.isLinedUp ? -1 : 1;
    const pa = playerMap.get(a.playerId)?.marketValue ?? 0;
    const pb = playerMap.get(b.playerId)?.marketValue ?? 0;
    return pb - pa;
  };

  byPos.GK.sort(sortFn);
  byPos.DEF.sort(sortFn);
  byPos.MID.sort(sortFn);
  byPos.FWD.sort(sortFn);

  const selected = new Set<string>();
  const clubCounts: Record<string, number> = {};

  const pickPos = (list: RosterEntry[], target: number) => {
    let picked = 0;
    for (const r of list) {
      if (picked >= target) break;
      const team = playerMap.get(r.playerId)?.teamShort ?? "";
      if ((clubCounts[team] ?? 0) >= maxSameClub) continue;
      selected.add(r.playerId);
      clubCounts[team] = (clubCounts[team] ?? 0) + 1;
      picked += 1;
    }
  };

  pickPos(byPos.GK, 1);
  pickPos(byPos.DEF, limits.DEF);
  pickPos(byPos.MID, limits.MID);
  pickPos(byPos.FWD, limits.FWD);
  return selected;
}

function createInitialWorkspace(): WorkspaceData {
  const leagues = createInitialWorkspaceLeagues();
  return {
    activeLeagueId: leagues[0].id,
    leagues,
  };
}

export function LeagueProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<WorkspaceData>(() => createInitialWorkspace());
  const [hydrated, setHydrated] = useState(false);
  const [mode, setMode] = useState<"supabase" | "demo">("demo");
  const [supabaseAuthenticated, setSupabaseAuthenticated] = useState(false);
  const [realLeaguesSummary, setRealLeaguesSummary] = useState<
    { id: string; name: string; inviteCode: string; currentRound: number; memberCount: number }[]
  >([]);
  const [realActiveLeague, setRealActiveLeague] = useState<LeagueState | null>(null);
  const [supabaseCatalog, setSupabaseCatalog] = useState({
    connected: false,
    playersCount: 0,
    coachesCount: 0,
  });

  const refreshFromSupabase = React.useCallback(async (requestedLeagueId?: string) => {
    try {
      const res = await loadRealLeagueStateAction(requestedLeagueId);
      setSupabaseAuthenticated(res.authenticated);
      setRealLeaguesSummary(res.leagues);
      if (res.authenticated && res.activeLeague) {
        setRealActiveLeague(res.activeLeague);
        setMode("supabase");
      } else {
        setRealActiveLeague(null);
        setMode("demo");
      }
    } catch {
      // Fallback silencioso a demo si Supabase no responde
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WorkspaceData;
        if (parsed && Array.isArray(parsed.leagues) && parsed.leagues.length > 0) {
          parsed.leagues = parsed.leagues.map((lg) => ({
            ...lg,
            settings: {
              ...lg.settings,
              playoffClausesEnabled: lg.settings.playoffClausesEnabled ?? true,
            },
            players: lg.players.map((pl) => ({
              ...pl,
              position: CATALOG_POS_MAP.get(pl.id) ?? pl.position,
              apiFootballId: PLAYER_API_IDS[pl.id] ?? pl.apiFootballId ?? null,
              photoUrl: PLAYER_PHOTOS[pl.id] ?? pl.photoUrl ?? null,
              teamLogoUrl: TEAM_LOGOS[pl.teamShort] ?? pl.teamLogoUrl ?? null,
            })),
            coaches: buildInitialCoaches().map((freshCoach) => {
              const existing = (lg.coaches ?? []).find((c) => c.id === freshCoach.id);
              return {
                ...freshCoach,
                marketValue: existing?.marketValue ?? freshCoach.marketValue,
                teamLogoUrl: TEAM_LOGOS[freshCoach.teamShort] ?? freshCoach.teamLogoUrl ?? null,
              };
            }),
          }));
          setWorkspace(parsed);
        }
      }
    } catch {
      // Ignore corrupt localStorage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Ignore quota
    }
  }, [workspace, hydrated]);

  // Hidratar catálogo completo (666 jugadores + 20 entrenadores) desde Supabase PostgreSQL
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    fetch("/api/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.connected || !Array.isArray(data.players)) return;
        setSupabaseCatalog({
          connected: true,
          playersCount: data.counts?.players ?? data.players.length,
          coachesCount: data.counts?.coaches ?? data.coaches?.length ?? 0,
        });

        type ApiPlayer = {
          id: string;
          apiFootballId: number;
          name: string;
          shortName: string;
          teamName: string;
          teamShort: string;
          teamLogoUrl: string | null;
          position: Position;
          marketValue: number;
          previousMarketValue: number;
          totalPoints: number;
          lastPoints: number;
          status: "available" | "doubt" | "injured";
          photoUrl: string | null;
        };

        const dbPlayers = data.players as ApiPlayer[];
        const dbByApiId = new Map(dbPlayers.map((p) => [p.apiFootballId, p]));

        setWorkspace((ws) => ({
          ...ws,
          leagues: ws.leagues.map((lg) => {
            const existingApiIds = new Set(
              lg.players.map((p) => p.apiFootballId).filter((id): id is number => Boolean(id))
            );

            // Actualizar posiciones/valores/fotos de los jugadores existentes si hubo overrides en Supabase
            const updatedExisting = lg.players.map((pl) => {
              const dbMatch = pl.apiFootballId ? dbByApiId.get(pl.apiFootballId) : undefined;
              if (!dbMatch) return pl;
              return {
                ...pl,
                position: dbMatch.position,
                teamName: dbMatch.teamName,
                teamShort: dbMatch.teamShort,
                teamLogoUrl: pl.teamLogoUrl ?? dbMatch.teamLogoUrl,
                photoUrl: pl.photoUrl ?? dbMatch.photoUrl,
              };
            });

            // Añadir los ~486 jugadores adicionales de las 20 plantillas completas de Supabase al pool libre
            const extras: Player[] = dbPlayers
              .filter((dp) => !existingApiIds.has(dp.apiFootballId))
              .map((dp) => ({
                id: `sb_${dp.apiFootballId}`,
                apiFootballId: dp.apiFootballId,
                name: dp.name,
                shortName: dp.shortName,
                teamName: dp.teamName,
                teamShort: dp.teamShort,
                teamLogoUrl: TEAM_LOGOS[dp.teamShort] ?? dp.teamLogoUrl,
                position: dp.position,
                marketValue: dp.marketValue,
                previousMarketValue: dp.previousMarketValue,
                totalPoints: dp.totalPoints,
                lastPoints: dp.lastPoints,
                status: dp.status,
                photoUrl: dp.photoUrl,
                seasonStats: {
                  matchesPlayed: 0,
                  minutesPlayed: 0,
                  goals: 0,
                  assists: 0,
                  cleanSheets: 0,
                  yellowCards: 0,
                  redCards: 0,
                  ratingSum: 0,
                  bestRoundPoints: 0,
                },
                priceHistory: [{ round: lg.currentRound, value: dp.marketValue }],
                ownershipHistory: [],
              }));

            return {
              ...lg,
              players: [...updatedExisting, ...extras],
            };
          }),
        }));
      })
      .catch(() => {
        // Fallback silencioso al catálogo local
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated]);

  // Cargar liga real de Supabase si hay usuario autenticado
  useEffect(() => {
    if (!hydrated) return;
    refreshFromSupabase();
  }, [hydrated, refreshFromSupabase]);

  const effectiveLeagues = useMemo<LeagueState[]>(() => {
    if (mode === "supabase" && realActiveLeague) {
      return realLeaguesSummary.map((summary) =>
        summary.id === realActiveLeague.id
          ? realActiveLeague
          : {
              ...realActiveLeague,
              id: summary.id,
              name: summary.name,
              inviteCode: summary.inviteCode,
              currentRound: summary.currentRound,
            }
      );
    }
    return workspace.leagues;
  }, [mode, realActiveLeague, realLeaguesSummary, workspace.leagues]);

  const state = useMemo(() => {
    if (mode === "supabase" && realActiveLeague) return realActiveLeague;
    return workspace.leagues.find((l) => l.id === workspace.activeLeagueId) ?? workspace.leagues[0];
  }, [mode, realActiveLeague, workspace]);

  const updateActiveLeague = (updater: (prev: LeagueState) => LeagueState) => {
    if (mode === "supabase") {
      setRealActiveLeague((prev) => (prev ? updater(prev) : prev));
      return;
    }
    setWorkspace((ws) => ({
      ...ws,
      leagues: ws.leagues.map((lg) => (lg.id === ws.activeLeagueId ? updater(lg) : lg)),
    }));
  };

  const playerMap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const coachMap = useMemo(() => new Map(state.coaches.map((c) => [c.id, c])), [state.coaches]);
  const profileMap = useMemo(() => new Map(state.profiles.map((p) => [p.id, p])), [state.profiles]);

  const activeUser = useMemo(
    () => state.profiles.find((p) => p.id === state.activeUserId) ?? state.profiles[0],
    [state.profiles, state.activeUserId]
  );

  const standings = useMemo(
    () => computeStandings(state.profiles, state.fixtures, state.rosters, state.players),
    [state.profiles, state.fixtures, state.rosters, state.players]
  );

  // --- MULTI-LIGA Y CONFIGURACIÓN ---

  const switchLeague = (leagueId: string) => {
    if (mode === "supabase") {
      void refreshFromSupabase(leagueId);
      return;
    }
    setWorkspace((ws) => {
      if (!ws.leagues.some((l) => l.id === leagueId)) return ws;
      return { ...ws, activeLeagueId: leagueId };
    });
  };

  const joinLeagueByCode = (inviteCode: string): ActionResult => {
    const clean = inviteCode.trim().toUpperCase();
    if (!clean) return { ok: false, message: "Introduce un código de invitación válido." };
    const found = workspace.leagues.find((l) => l.inviteCode.toUpperCase() === clean);
    if (!found) {
      return {
        ok: false,
        message: `No se encontró ninguna liga con el código "${clean}". Prueba con CLZ-2627 o CLZ-7BYE.`,
      };
    }
    setWorkspace((ws) => ({ ...ws, activeLeagueId: found.id }));
    return { ok: true, message: `Te has unido a "${found.name}" (${found.inviteCode}).` };
  };

  const createLeague = (opts: Omit<CreateLeagueOptions, "id">): LeagueState => {
    const newLeague = createLeagueState({
      ...opts,
      id: uid("league"),
    });
    setWorkspace((ws) => ({
      activeLeagueId: newLeague.id,
      leagues: [...ws.leagues, newLeague],
    }));
    return newLeague;
  };

  const updateLeagueSettings = (partial: Partial<LeagueSettings>): ActionResult => {
    if (!activeUser.isAdmin) {
      return { ok: false, message: "Solo el administrador de la liga puede modificar la configuración." };
    }
    const nextSettings: LeagueSettings = {
      ...state.settings,
      ...partial,
      captainMultipliers: {
        ...state.settings.captainMultipliers,
        ...(partial.captainMultipliers ?? {}),
      },
    };
    updateActiveLeague((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
    if (mode === "supabase") {
      void updateRealLeagueSettingsAction(state.id, nextSettings).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return { ok: true, message: "Configuración de la liga actualizada." };
  };

  // --- MODO DIOS Y RESET ---

  const setActiveUser = (userId: string) => {
    updateActiveLeague((prev) => ({ ...prev, activeUserId: userId }));
  };

  const resetSandbox = () => {
    const fresh = createInitialWorkspace();
    setWorkspace(fresh);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  // --- PLANTILLA, CAPITÁN, SUPLENTE ACTIVO Y CLÁUSULAS ---

  const setFormation = (formation: FormationKey): ActionResult => {
    updateActiveLeague((prev) => {
      const pMap = new Map(prev.players.map((p) => [p.id, p]));
      const userRoster = prev.rosters.filter((r) => r.userId === prev.activeUserId);
      const selected = autoAssignValidLineup(
        userRoster,
        pMap,
        formation,
        prev.settings.maxSameClubInLineup
      );
      const currentCap = prev.captains[prev.activeUserId];
      const nextCap = currentCap && selected.has(currentCap) ? currentCap : Array.from(selected)[0] ?? null;

      return {
        ...prev,
        formations: { ...prev.formations, [prev.activeUserId]: formation },
        captains: { ...prev.captains, [prev.activeUserId]: nextCap },
        rosters: prev.rosters.map((r) =>
          r.userId === prev.activeUserId ? { ...r, isLinedUp: selected.has(r.playerId) } : r
        ),
      };
    });
    if (mode === "supabase") {
      void updateFormationAction(state.id, formation).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `Formación cambiada a ${formation}.` };
  };

  const toggleLineupPlayer = (playerId: string): ActionResult => {
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Jugador no encontrado en tu plantilla." };

    const formation = state.formations[state.activeUserId] ?? "4-3-3";
    const limits = FORMATIONS[formation];
    const maxForPos = player.position === "GK" ? 1 : limits[player.position];

    if (entry.isLinedUp) {
      updateActiveLeague((prev) => ({
        ...prev,
        captains:
          prev.captains[prev.activeUserId] === playerId
            ? { ...prev.captains, [prev.activeUserId]: null }
            : prev.captains,
        rosters: prev.rosters.map((r) => (r.id === entry.id ? { ...r, isLinedUp: false } : r)),
      }));
      if (mode === "supabase") {
        void toggleLineupPlayerAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
      }
      return { ok: true, message: `${player.shortName} movido al banquillo.` };
    }

    const myStarters = state.rosters.filter((r) => r.userId === state.activeUserId && r.isLinedUp);

    const samePosCount = myStarters.filter(
      (r) => playerMap.get(r.playerId)?.position === player.position
    ).length;
    if (samePosCount >= maxForPos) {
      return {
        ok: false,
        message: `Tu formación ${formation} solo permite ${maxForPos} en esa línea. Quita un titular o cambia de formación.`,
      };
    }

    // Límite de jugadores del mismo club real en el 11
    const sameClubCount = myStarters.filter(
      (r) => playerMap.get(r.playerId)?.teamShort === player.teamShort
    ).length;
    if (sameClubCount >= state.settings.maxSameClubInLineup) {
      return {
        ok: false,
        message: `Límite de liga: máximo ${state.settings.maxSameClubInLineup} jugadores del mismo club real (${player.teamName}) en el 11.`,
      };
    }

    updateActiveLeague((prev) => ({
      ...prev,
      activeBench:
        prev.activeBench[prev.activeUserId] === playerId
          ? { ...prev.activeBench, [prev.activeUserId]: null }
          : prev.activeBench,
      rosters: prev.rosters.map((r) => (r.id === entry.id ? { ...r, isLinedUp: true } : r)),
    }));
    if (mode === "supabase") {
      void toggleLineupPlayerAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `${player.shortName} incluido en el once titular.` };
  };

  const setCaptain = (playerId: string): ActionResult => {
    if (!state.settings.captainsEnabled) {
      return { ok: false, message: "El módulo de Capitanes está desactivado en esta liga." };
    }
    const entry = state.rosters.find(
      (r) => r.userId === state.activeUserId && r.playerId === playerId && r.isLinedUp
    );
    const player = playerMap.get(playerId);
    if (!entry || !player) {
      return { ok: false, message: "Solo puedes elegir como capitán a un jugador de tu 11 titular." };
    }
    const mult = state.settings.captainMultipliers[player.position];
    updateActiveLeague((prev) => ({
      ...prev,
      captains: { ...prev.captains, [prev.activeUserId]: playerId },
    }));
    if (mode === "supabase") {
      void setCaptainAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `${player.shortName} designado Capitán (×${mult}).` };
  };

  const setActiveBench = (playerId: string | null): ActionResult => {
    if (!state.settings.activeBenchEnabled) {
      return { ok: false, message: "El Suplente Activo (80%) está desactivado en esta liga." };
    }
    if (playerId === null) {
      updateActiveLeague((prev) => ({
        ...prev,
        activeBench: { ...prev.activeBench, [prev.activeUserId]: null },
      }));
      if (mode === "supabase") {
        void setActiveBenchAction(state.id, null).then(() => refreshFromSupabase(state.id));
      }
      return { ok: true, message: "Suplente activo retirado." };
    }
    const entry = state.rosters.find(
      (r) => r.userId === state.activeUserId && r.playerId === playerId && !r.isLinedUp
    );
    const player = playerMap.get(playerId);
    if (!entry || !player) {
      return { ok: false, message: "Solo puedes elegir como Suplente Activo a un jugador del banquillo." };
    }
    updateActiveLeague((prev) => ({
      ...prev,
      activeBench: { ...prev.activeBench, [prev.activeUserId]: playerId },
    }));
    if (mode === "supabase") {
      void setActiveBenchAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `${player.shortName} asignado como Suplente Activo (80%).` };
  };

  const raiseClause = (playerId: string, increaseAmount: number): ActionResult => {
    if (increaseAmount <= 0) return { ok: false, message: "Introduce una subida válida." };
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Solo puedes subir la cláusula de tus jugadores." };

    const cost = calculateClauseRaiseCost(increaseAmount, state.settings.clauseRaiseCostRatio);
    if (activeUser.budget < cost) {
      return {
        ok: false,
        message: `Saldo insuficiente. Necesitas ${formatEuros(cost)} para subir la cláusula en ${formatEuros(increaseAmount)}.`,
      };
    }

    const newClause = entry.secretClause + increaseAmount;
    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, budget: p.budget - cost } : p
      ),
      rosters: prev.rosters.map((r) => (r.id === entry.id ? { ...r, secretClause: newClause } : r)),
    }));
    if (mode === "supabase") {
      void raiseClauseAction(state.id, "player", playerId, increaseAmount).then(() =>
        refreshFromSupabase(state.id)
      );
    }

    return {
      ok: true,
      message: `Cláusula de ${player.shortName} subida a ${formatEuros(newClause)} por ${formatEuros(cost)}.`,
    };
  };

  const sellPlayerToMarket = (playerId: string): ActionResult => {
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Jugador no encontrado." };

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, budget: p.budget + player.marketValue } : p
      ),
      players: recordOwnershipTransfer(
        prev.players,
        player.id,
        null,
        prev.currentRound,
        player.marketValue,
        "market"
      ),
      captains:
        prev.captains[prev.activeUserId] === playerId
          ? { ...prev.captains, [prev.activeUserId]: null }
          : prev.captains,
      activeBench:
        prev.activeBench[prev.activeUserId] === playerId
          ? { ...prev.activeBench, [prev.activeUserId]: null }
          : prev.activeBench,
      rosters: prev.rosters.filter((r) => r.id !== entry.id),
      activities: [
        {
          id: uid("act"),
          timestamp: prev.simulatedDate,
          type: "market",
          title: "Venta al mercado",
          description: `${activeUser.username} vendió a ${player.shortName} al mercado libre por ${formatEuros(player.marketValue)}.`,
          amount: player.marketValue,
        },
        ...prev.activities,
      ],
    }));
    if (mode === "supabase") {
      void sellPlayerAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `${player.shortName} vendido por ${formatEuros(player.marketValue)}.` };
  };

  const toggleListPlayerForSale = (playerId: string, askingPrice?: number): ActionResult => {
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Jugador no encontrado en tu plantilla." };

    const willList = !entry.isListedForSale;
    const price = askingPrice && askingPrice > 0 ? askingPrice : player.marketValue;
    updateActiveLeague((prev) => ({
      ...prev,
      rosters: prev.rosters.map((r) =>
        r.id === entry.id
          ? {
              ...r,
              isListedForSale: willList,
              askingPrice: willList ? price : null,
              listedForSaleAt: willList ? prev.simulatedDate : null,
              computerOfferAmount: null,
            }
          : r
      ),
    }));
    if (mode === "supabase") {
      void toggleListPlayerForSaleAction(state.id, playerId, askingPrice).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return {
      ok: true,
      message: willList
        ? `${player.shortName} puesto en venta. Recibirás oferta de La Máquina (±5%) en el próximo mercado.`
        : `${player.shortName} retirado de la venta.`,
    };
  };

  const acceptComputerOffer = (playerId: string): ActionResult => {
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player || !entry.computerOfferAmount) {
      return { ok: false, message: "Aún no tienes oferta de La Máquina por este jugador." };
    }
    const offerAmount = entry.computerOfferAmount;
    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, budget: p.budget + offerAmount } : p
      ),
      rosters: prev.rosters.filter((r) => r.id !== entry.id),
    }));
    if (mode === "supabase") {
      void acceptComputerOfferAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }
    return {
      ok: true,
      message: `${player.shortName} vendido a La Máquina por ${formatEuros(offerAmount)}.`,
    };
  };

  const sendSaleOffer = (playerId: string, amount: number): ActionResult => {
    if (amount <= 0) return { ok: false, message: "Introduce una oferta válida." };
    const entry = state.rosters.find((r) => r.playerId === playerId && r.isListedForSale);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Este jugador no está en venta." };
    if (entry.userId === state.activeUserId) {
      return { ok: false, message: "No puedes ofertar por tu propio jugador." };
    }
    if (mode === "supabase") {
      void sendSaleOfferAction(state.id, playerId, amount).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return {
      ok: true,
      message: `Oferta de ${formatEuros(amount)} enviada por ${player.shortName}.`,
    };
  };

  const togglePlayoffLock = (playerId: string): ActionResult => {
    const entry = state.rosters.find((r) => r.userId === state.activeUserId && r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Jugador no encontrado." };

    if (entry.isPlayoffProtected) {
      return { ok: false, message: `${player.shortName} ya tiene un candado de inmunidad activo.` };
    }
    if (activeUser.playoffLocksRemaining <= 0) {
      return { ok: false, message: "No te quedan candados de inmunidad de Playoffs." };
    }

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, playoffLocksRemaining: p.playoffLocksRemaining - 1 } : p
      ),
      rosters: prev.rosters.map((r) =>
        r.id === entry.id ? { ...r, isPlayoffProtected: true } : r
      ),
      activities: [
        {
          id: uid("act"),
          timestamp: prev.simulatedDate,
          type: "playoffs",
          title: "Candado de Playoffs activado",
          description: `${activeUser.username} ha blindado a ${player.shortName} con un candado de inmunidad.`,
        },
        ...prev.activities,
      ],
    }));
    if (mode === "supabase") {
      void togglePlayoffLockAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
    }

    return { ok: true, message: `Candado de inmunidad aplicado a ${player.shortName}.` };
  };

  // --- ENTRENADORES (PUJAS OCULTAS, MÁX. 1 POR USUARIO, +20% SINERGIA, CLAUSULABLES IGUAL QUE JUGADORES) ---

  const placeCoachMarketBid = (coachId: string, amount: number): ActionResult => {
    if (!state.settings.coachesEnabled) {
      return { ok: false, message: "El módulo de Entrenadores está desactivado en esta liga." };
    }
    const alreadyHasCoach = state.coachRosters.some((c) => c.userId === state.activeUserId);
    if (alreadyHasCoach) {
      return {
        ok: false,
        message: "Ya tienes 1 entrenador en propiedad (límite máximo: 1). Libéralo antes de pujar por otro.",
      };
    }
    const coach = coachMap.get(coachId);
    if (!coach || !state.coachMarketIds.includes(coachId)) {
      return { ok: false, message: "Este entrenador no está en el mercado hoy." };
    }
    if (amount < coach.marketValue) {
      return { ok: false, message: `La puja mínima es ${formatEuros(coach.marketValue)}.` };
    }

    updateActiveLeague((prev) => {
      const existing = (prev.coachMarketBids ?? []).find(
        (b) => b.coachId === coachId && b.userId === prev.activeUserId
      );
      const nextBids = existing
        ? prev.coachMarketBids.map((b) =>
            b.id === existing.id ? { ...b, amount, createdAt: prev.simulatedDate } : b
          )
        : [
            ...(prev.coachMarketBids ?? []),
            {
              id: uid("cbid"),
              coachId,
              userId: prev.activeUserId,
              amount,
              createdAt: prev.simulatedDate,
            },
          ];
      return { ...prev, coachMarketBids: nextBids };
    });
    if (mode === "supabase") {
      void placeCoachMarketBidAction(state.id, coachId, amount).then(() =>
        refreshFromSupabase(state.id)
      );
    }

    return {
      ok: true,
      message: `Puja oculta registrada por ${coach.name} (${formatEuros(amount)}). Se resolverá a las 06:00 AM.`,
    };
  };

  const cancelCoachMarketBid = (coachId: string) => {
    updateActiveLeague((prev) => ({
      ...prev,
      coachMarketBids: (prev.coachMarketBids ?? []).filter(
        (b) => !(b.coachId === coachId && b.userId === prev.activeUserId)
      ),
    }));
    if (mode === "supabase") {
      void cancelCoachMarketBidAction(state.id, coachId).then(() => refreshFromSupabase(state.id));
    }
  };

  const releaseCoach = (): ActionResult => {
    const entry = state.coachRosters.find((c) => c.userId === state.activeUserId);
    if (!entry) return { ok: false, message: "No tienes entrenador en propiedad." };
    const coach = coachMap.get(entry.coachId);
    const refund = coach?.marketValue ?? 0;

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, budget: p.budget + refund } : p
      ),
      coachRosters: prev.coachRosters.filter((c) => c.id !== entry.id),
    }));
    if (mode === "supabase") {
      void releaseCoachAction(state.id).then(() => refreshFromSupabase(state.id));
    }
    return { ok: true, message: `${coach?.name ?? "Entrenador"} liberado (+${formatEuros(refund)}).` };
  };

  const raiseCoachClause = (coachId: string, increaseAmount: number): ActionResult => {
    const entry = state.coachRosters.find((c) => c.userId === state.activeUserId && c.coachId === coachId);
    const coach = coachMap.get(coachId);
    if (!entry || !coach || increaseAmount <= 0) return { ok: false, message: "Operación inválida." };
    const cost = calculateClauseRaiseCost(increaseAmount, state.settings.clauseRaiseCostRatio);
    if (activeUser.budget < cost) return { ok: false, message: `Saldo insuficiente (${formatEuros(cost)}).` };

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === prev.activeUserId ? { ...p, budget: p.budget - cost } : p
      ),
      coachRosters: prev.coachRosters.map((c) =>
        c.id === entry.id ? { ...c, secretClause: c.secretClause + increaseAmount } : c
      ),
    }));
    if (mode === "supabase") {
      void raiseClauseAction(state.id, "coach", coachId, increaseAmount).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return { ok: true, message: `Cláusula de ${coach.name} subida a ${formatEuros(entry.secretClause + increaseAmount)}.` };
  };

  const attemptCoachClausulazo = async (
    coachId: string,
    bidAmount: number
  ): Promise<ClausulazoResult> => {
    if (mode === "supabase") {
      const res = await attemptClausulazoAction(state.id, "coach", coachId, bidAmount);
      await refreshFromSupabase(state.id);
      return res;
    }
    if (!state.settings.coachesEnabled) {
      return { ok: false, message: "El módulo de Entrenadores está desactivado." };
    }
    const blockReason = getPlayoffClauseBlockReason(
      state.playoffs.stage,
      state.profiles.length,
      state.settings
    );
    if (blockReason) return { ok: false, message: blockReason };
    const alreadyHasCoach = state.coachRosters.some((c) => c.userId === state.activeUserId);
    if (alreadyHasCoach) {
      return { ok: false, message: "Ya tienes un entrenador en propiedad (límite máximo: 1). Libéralo antes de clausular otro." };
    }
    const entry = state.coachRosters.find((c) => c.coachId === coachId);
    const coach = coachMap.get(coachId);
    if (!entry || !coach || entry.userId === state.activeUserId) {
      return { ok: false, message: "Entrenador no disponible para clausulazo." };
    }
    if (entry.clauseLockedUntil && new Date(entry.clauseLockedUntil).getTime() > new Date(state.simulatedDate).getTime()) {
      return { ok: false, message: "Este entrenador tiene la cláusula bloqueada." };
    }

    const commission = calculateClauseCommission(bidAmount, state.settings.clauseCommissionRate);
    const seller = profileMap.get(entry.userId)!;
    const isHit = bidAmount >= entry.secretClause;

    if (isHit) {
      const totalCost = bidAmount + commission;
      updateActiveLeague((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id === prev.activeUserId) return { ...p, budget: p.budget - totalCost };
          if (p.id === seller.id) return { ...p, budget: p.budget + bidAmount };
          return p;
        }),
        coachRosters: prev.coachRosters.map((c) =>
          c.id === entry.id
            ? {
                ...c,
                userId: prev.activeUserId,
                clauseLockedUntil: addDays(prev.simulatedDate, prev.settings.clauseLockDays),
                secretClause: calculateInitialClause(bidAmount, coach.marketValue),
              }
            : c
        ),
        activities: [
          {
            id: uid("act"),
            timestamp: prev.simulatedDate,
            type: "clausulazo",
            title: `¡CLAUSULAZO DE ENTRENADOR! ${coach.name}`,
            description: `${activeUser.username} clausuló a ${coach.name} (${seller.teamName}) por ${formatEuros(bidAmount)}.`,
            amount: bidAmount,
          },
          ...prev.activities,
        ],
      }));
      return {
        ok: true,
        outcome: "executed",
        commission,
        message: `¡Clausulazo ejecutado! ${coach.name} (${coach.teamName}) es ahora tu entrenador.`,
      };
    }

    const compensation = calculateSellerCompensation(
      bidAmount,
      coach.marketValue,
      state.settings.sellerCompensationRate
    );
    const newOffer: ClauseOffer = {
      id: uid("co"),
      targetType: "coach",
      fromUserId: state.activeUserId,
      toUserId: seller.id,
      playerId: coach.id,
      offerAmount: bidAmount,
      commissionPaid: commission,
      status: "pending",
      createdAt: state.simulatedDate,
      expiresAt: addHours(state.simulatedDate, 24),
    };
    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id === prev.activeUserId) return { ...p, budget: p.budget - commission };
        if (p.id === seller.id) return { ...p, budget: p.budget + compensation };
        return p;
      }),
      clauseOffers: [newOffer, ...prev.clauseOffers],
    }));
    return {
      ok: true,
      outcome: "offer",
      commission,
      compensation,
      message: `Cláusula no alcanzada. Has perdido la comisión (${formatEuros(commission)}), ${seller.username} recibe ${formatEuros(compensation)} de compensación y tu puja queda como Oferta Formal (24h).`,
    };
  };

  // --- MERCADO LIBRE Y CLAUSULAZOS DE JUGADORES ---

  const placeMarketBid = (listingId: string, amount: number): ActionResult => {
    const listing = state.marketListings.find((l) => l.id === listingId);
    if (!listing) return { ok: false, message: "Este jugador ya no está en el mercado." };
    if (amount < listing.basePrice) {
      return { ok: false, message: `La puja mínima es ${formatEuros(listing.basePrice)}.` };
    }
    const player = playerMap.get(listing.playerId);
    updateActiveLeague((prev) => {
      const existing = prev.marketBids.find(
        (b) => b.listingId === listingId && b.userId === prev.activeUserId
      );
      const nextBids = existing
        ? prev.marketBids.map((b) =>
            b.id === existing.id ? { ...b, amount, createdAt: prev.simulatedDate } : b
          )
        : [
            ...prev.marketBids,
            {
              id: uid("bid"),
              listingId,
              userId: prev.activeUserId,
              amount,
              createdAt: prev.simulatedDate,
            },
          ];
      return { ...prev, marketBids: nextBids };
    });
    if (mode === "supabase") {
      void placeMarketBidAction(state.id, listingId, amount).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return {
      ok: true,
      message: `Puja oculta registrada por ${player?.shortName ?? "jugador"} (${formatEuros(amount)}).`,
    };
  };

  const cancelMarketBid = (listingId: string) => {
    updateActiveLeague((prev) => ({
      ...prev,
      marketBids: prev.marketBids.filter(
        (b) => !(b.listingId === listingId && b.userId === prev.activeUserId)
      ),
    }));
    if (mode === "supabase") {
      void cancelMarketBidAction(state.id, listingId).then(() => refreshFromSupabase(state.id));
    }
  };

  const attemptClausulazo = async (
    playerId: string,
    bidAmount: number
  ): Promise<ClausulazoResult> => {
    if (mode === "supabase") {
      const res = await attemptClausulazoAction(state.id, "player", playerId, bidAmount);
      await refreshFromSupabase(state.id);
      return res;
    }
    const blockReason = getPlayoffClauseBlockReason(
      state.playoffs.stage,
      state.profiles.length,
      state.settings
    );
    if (blockReason) return { ok: false, message: blockReason };
    const entry = state.rosters.find((r) => r.playerId === playerId);
    const player = playerMap.get(playerId);
    if (!entry || !player) return { ok: false, message: "Jugador no disponible." };
    if (entry.userId === state.activeUserId) {
      return { ok: false, message: "No puedes intentar un clausulazo sobre tu propio jugador." };
    }
    if (isClauseLocked(entry, state.simulatedDate)) {
      return { ok: false, message: "Este jugador tiene la cláusula bloqueada actualmente." };
    }
    if (bidAmount <= 0) return { ok: false, message: "Introduce una puja válida." };

    const commission = calculateClauseCommission(bidAmount, state.settings.clauseCommissionRate);
    if (activeUser.budget < commission) {
      return {
        ok: false,
        message: `Saldo insuficiente para cubrir la comisión (${formatEuros(commission)}).`,
      };
    }

    const seller = profileMap.get(entry.userId)!;
    const isHit = bidAmount >= entry.secretClause;

    if (isHit) {
      const totalCost = bidAmount + commission;
      const newClause = calculateInitialClause(bidAmount, player.marketValue);
      const lockedUntil = addDays(state.simulatedDate, state.settings.clauseLockDays);

      updateActiveLeague((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id === prev.activeUserId) return { ...p, budget: p.budget - totalCost };
          if (p.id === seller.id) return { ...p, budget: p.budget + bidAmount };
          return p;
        }),
        players: recordOwnershipTransfer(
          prev.players,
          player.id,
          prev.activeUserId,
          prev.currentRound,
          bidAmount,
          "clausulazo"
        ),
        rosters: prev.rosters.map((r) =>
          r.id === entry.id
            ? {
                ...r,
                userId: prev.activeUserId,
                isLinedUp: false,
                clauseLockedUntil: lockedUntil,
                isPlayoffProtected: false,
                secretClause: newClause,
              }
            : r
        ),
        clauseOffers: [
          {
            id: uid("co"),
            fromUserId: prev.activeUserId,
            toUserId: seller.id,
            playerId: player.id,
            offerAmount: bidAmount,
            commissionPaid: commission,
            status: "executed_clause",
            createdAt: prev.simulatedDate,
            expiresAt: prev.simulatedDate,
          },
          ...prev.clauseOffers,
        ],
        activities: [
          {
            id: uid("act"),
            timestamp: prev.simulatedDate,
            type: "clausulazo",
            title: `¡CLAUSULAZO! ${player.shortName} cambia de club`,
            description: `${activeUser.username} ejecutó la cláusula de ${player.shortName} (${seller.teamName}) por ${formatEuros(bidAmount)}. Bloqueado ${prev.settings.clauseLockDays} días.`,
            amount: bidAmount,
          },
          ...prev.activities,
        ],
      }));

      return {
        ok: true,
        outcome: "executed",
        commission,
        message: `¡CLAUSULAZO EJECUTADO! ${player.shortName} ya es tuyo (bloqueado ${state.settings.clauseLockDays} días). Comisión: ${formatEuros(commission)}.`,
      };
    }

    // Fallo de tanteo (privado): comprador paga comisión, vendedor recibe compensación
    const compensation = calculateSellerCompensation(
      bidAmount,
      player.marketValue,
      state.settings.sellerCompensationRate
    );
    const newOffer: ClauseOffer = {
      id: uid("co"),
      fromUserId: state.activeUserId,
      toUserId: seller.id,
      playerId: player.id,
      offerAmount: bidAmount,
      commissionPaid: commission,
      status: "pending",
      createdAt: state.simulatedDate,
      expiresAt: addHours(state.simulatedDate, 24),
    };

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id === prev.activeUserId) return { ...p, budget: p.budget - commission };
        if (p.id === seller.id) return { ...p, budget: p.budget + compensation };
        return p;
      }),
      clauseOffers: [newOffer, ...prev.clauseOffers],
    }));

    return {
      ok: true,
      outcome: "offer",
      commission,
      compensation,
      message: `Cláusula no alcanzada. Has perdido ${(state.settings.clauseCommissionRate * 100).toFixed(1)}% (${formatEuros(commission)}), ${seller.username} recibe ${formatEuros(compensation)} de compensación y tu puja queda como Oferta Formal (24h).`,
    };
  };

  const respondToOffer = (offerId: string, accept: boolean): ActionResult => {
    const offer = state.clauseOffers.find((o) => o.id === offerId);
    if (!offer || offer.status !== "pending") return { ok: false, message: "La oferta ya no está pendiente." };
    if (offer.toUserId !== state.activeUserId) return { ok: false, message: "Solo el dueño puede responder." };

    if (mode === "supabase") {
      void respondToOfferAction(state.id, offerId, accept).then(() =>
        refreshFromSupabase(state.id)
      );
      return {
        ok: true,
        message: accept ? "Aceptando oferta en servidor..." : "Rechazando oferta...",
      };
    }

    const buyer = profileMap.get(offer.fromUserId);
    if (!buyer) return { ok: false, message: "Datos inválidos." };

    // Caso oferta por ENTRENADOR
    if (offer.targetType === "coach") {
      const coach = coachMap.get(offer.playerId);
      if (!coach) return { ok: false, message: "Entrenador no encontrado." };
      if (!accept) {
        updateActiveLeague((prev) => ({
          ...prev,
          clauseOffers: prev.clauseOffers.map((o) =>
            o.id === offerId ? { ...o, status: "rejected" } : o
          ),
        }));
        return { ok: true, message: `Oferta por ${coach.name} rechazada.` };
      }
      const buyerAlreadyHasCoach = state.coachRosters.some((c) => c.userId === offer.fromUserId);
      if (buyerAlreadyHasCoach) {
        return { ok: false, message: `${buyer.username} ya tiene 1 entrenador en propiedad.` };
      }
      const cEntry = state.coachRosters.find(
        (c) => c.coachId === coach.id && c.userId === offer.toUserId
      );
      if (!cEntry) return { ok: false, message: "Ya no posees a este entrenador." };

      const newClause = calculateInitialClause(offer.offerAmount, coach.marketValue);
      const lockedUntil = addDays(state.simulatedDate, state.settings.clauseLockDays);
      updateActiveLeague((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id === offer.fromUserId) return { ...p, budget: p.budget - offer.offerAmount };
          if (p.id === offer.toUserId) return { ...p, budget: p.budget + offer.offerAmount };
          return p;
        }),
        coachRosters: prev.coachRosters.map((c) =>
          c.id === cEntry.id
            ? { ...c, userId: offer.fromUserId, clauseLockedUntil: lockedUntil, secretClause: newClause }
            : c
        ),
        clauseOffers: prev.clauseOffers.map((o) =>
          o.id === offerId ? { ...o, status: "accepted" } : o
        ),
        activities: [
          {
            id: uid("act"),
            timestamp: prev.simulatedDate,
            type: "offer",
            title: `Traspaso de entrenador: ${coach.name}`,
            description: `${activeUser.username} aceptó la oferta de ${buyer.username} de ${formatEuros(offer.offerAmount)} por ${coach.name}.`,
            amount: offer.offerAmount,
          },
          ...prev.activities,
        ],
      }));
      return { ok: true, message: `Oferta aceptada. ${coach.name} pasa a ${buyer.teamName}.` };
    }

    const player = playerMap.get(offer.playerId);
    if (!player) return { ok: false, message: "Datos inválidos." };

    if (!accept) {
      updateActiveLeague((prev) => ({
        ...prev,
        clauseOffers: prev.clauseOffers.map((o) =>
          o.id === offerId ? { ...o, status: "rejected" } : o
        ),
      }));
      return { ok: true, message: `Oferta por ${player.shortName} rechazada.` };
    }

    const entry = state.rosters.find((r) => r.playerId === offer.playerId && r.userId === offer.toUserId);
    if (!entry) return { ok: false, message: "Ya no posees a este jugador." };

    const newClause = calculateInitialClause(offer.offerAmount, player.marketValue);
    const lockedUntil = addDays(state.simulatedDate, state.settings.clauseLockDays);

    updateActiveLeague((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id === offer.fromUserId) return { ...p, budget: p.budget - offer.offerAmount };
        if (p.id === offer.toUserId) return { ...p, budget: p.budget + offer.offerAmount };
        return p;
      }),
      players: recordOwnershipTransfer(
        prev.players,
        player.id,
        offer.fromUserId,
        prev.currentRound,
        offer.offerAmount,
        "offer"
      ),
      rosters: prev.rosters.map((r) =>
        r.id === entry.id
          ? {
              ...r,
              userId: offer.fromUserId,
              isLinedUp: false,
              clauseLockedUntil: lockedUntil,
              isPlayoffProtected: false,
              secretClause: newClause,
            }
          : r
      ),
      clauseOffers: prev.clauseOffers.map((o) =>
        o.id === offerId ? { ...o, status: "accepted" } : o
      ),
      activities: [
        {
          id: uid("act"),
          timestamp: prev.simulatedDate,
          type: "offer",
          title: `Traspaso acordado: ${player.shortName}`,
          description: `${activeUser.username} aceptó la oferta de ${buyer.username} de ${formatEuros(offer.offerAmount)} por ${player.shortName}.`,
          amount: offer.offerAmount,
        },
        ...prev.activities,
      ],
    }));

    return { ok: true, message: `Oferta aceptada. ${player.shortName} pasa a ${buyer.teamName}.` };
  };

  // --- SIMULACIÓN DE TIEMPO ---

  const simulateDailyMarketUpdate = (): ActionResult => {
    let resolvedCount = 0;
    updateActiveLeague((prev) => {
      const nextDateObj = new Date(prev.simulatedDate);
      nextDateObj.setDate(nextDateObj.getDate() + 1);
      nextDateObj.setHours(6, 0, 0, 0);
      const nextDate = nextDateObj.toISOString();

      const pMap = new Map(prev.players.map((p) => [p.id, p]));
      const profMap = new Map(prev.profiles.map((p) => [p.id, { ...p }]));
      let nextPlayers = [...prev.players];
      const nextRosters = [...prev.rosters];
      const newEvents: ActivityEvent[] = [];

      for (const listing of prev.marketListings) {
        const bids = prev.marketBids
          .filter((b) => b.listingId === listing.id)
          .sort((a, b) => b.amount - a.amount);
        if (bids.length === 0) continue;

        const winnerBid = bids[0];
        const winnerProf = profMap.get(winnerBid.userId);
        const player = pMap.get(listing.playerId);
        if (!winnerProf || !player) continue;

        winnerProf.budget -= winnerBid.amount;
        nextRosters.push({
          id: uid("r"),
          userId: winnerProf.id,
          playerId: player.id,
          isLinedUp: false,
          clauseLockedUntil: addDays(nextDate, prev.settings.clauseLockDays),
          isPlayoffProtected: false,
          secretClause: calculateInitialClause(winnerBid.amount, player.marketValue),
        });
        nextPlayers = recordOwnershipTransfer(
          nextPlayers,
          player.id,
          winnerProf.id,
          prev.currentRound,
          winnerBid.amount,
          "market"
        );
        resolvedCount += 1;
        newEvents.push({
          id: uid("act"),
          timestamp: nextDate,
          type: "market",
          title: `Fichaje de mercado: ${player.shortName}`,
          description: `${winnerProf.username} ganó la puja oculta por ${player.shortName} (${formatEuros(winnerBid.amount)}).`,
          amount: winnerBid.amount,
        });
      }

      const nextOffers = prev.clauseOffers.map((o) =>
        o.status === "pending" && new Date(o.expiresAt).getTime() <= new Date(nextDate).getTime()
          ? { ...o, status: "expired" as const }
          : o
      );

      const ownedSet = new Set(nextRosters.map((r) => r.playerId));
      const freeAgents = nextPlayers.filter((p) => !ownedSet.has(p.id));
      const shuffled = [...freeAgents].sort(() => Math.random() - 0.5);
      const nextListings: MarketListing[] = shuffled.slice(0, 10).map((p, i) => ({
        id: uid(`ml_${i}`),
        playerId: p.id,
        listedAt: nextDate,
        expiresAt: addHours(nextDate, 24),
        basePrice: p.marketValue,
      }));

      // Resolver pujas ocultas de entrenadores libres
      const cMap = new Map(prev.coaches.map((c) => [c.id, c]));
      const nextCoachRosters = [...prev.coachRosters];
      for (const cid of prev.coachMarketIds) {
        const cBids = (prev.coachMarketBids ?? [])
          .filter((b) => b.coachId === cid)
          .sort((a, b) => b.amount - a.amount);
        for (const bid of cBids) {
          if (nextCoachRosters.some((cr) => cr.userId === bid.userId)) continue;
          const winnerProf = profMap.get(bid.userId);
          const coach = cMap.get(cid);
          if (!winnerProf || !coach) continue;
          winnerProf.budget -= bid.amount;
          nextCoachRosters.push({
            id: uid("cr"),
            userId: winnerProf.id,
            coachId: coach.id,
            clauseLockedUntil: addDays(nextDate, prev.settings.clauseLockDays),
            secretClause: calculateInitialClause(bid.amount, coach.marketValue),
          });
          resolvedCount += 1;
          newEvents.push({
            id: uid("act"),
            timestamp: nextDate,
            type: "market",
            title: `Fichaje de entrenador: ${coach.name}`,
            description: `${winnerProf.username} ganó la puja oculta por ${coach.name} (${formatEuros(bid.amount)}).`,
            amount: bid.amount,
          });
          break;
        }
      }

      // Renovar 3 entrenadores libres en el mercado
      const ownedCoaches = new Set(nextCoachRosters.map((c) => c.coachId));
      const freeCoaches = prev.coaches.filter((c) => !ownedCoaches.has(c.id));
      const nextCoachMarket = [...freeCoaches]
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map((c) => c.id);

      newEvents.unshift({
        id: uid("act"),
        timestamp: nextDate,
        type: "market",
        title: "Actualización diaria de mercado (06:00 AM)",
        description: `${resolvedCount} fichajes resueltos y ${nextListings.length} nuevos jugadores + ${nextCoachMarket.length} entrenadores publicados.`,
      });

      return {
        ...prev,
        simulatedDate: nextDate,
        profiles: Array.from(profMap.values()),
        players: nextPlayers,
        rosters: nextRosters,
        coachRosters: nextCoachRosters,
        coachMarketIds: nextCoachMarket,
        coachMarketBids: [],
        marketListings: nextListings,
        marketBids: [],
        clauseOffers: nextOffers,
        activities: [...newEvents, ...prev.activities],
      };
    });

    return { ok: true, message: "Cron 06:00 AM simulado: mercado y entrenadores renovados." };
  };

  const buildSnapshotsForMatchday = (prev: LeagueState, mdId: string): LineupSnapshot[] => {
    const cMap = new Map(prev.coaches.map((c) => [c.id, c]));
    return prev.profiles.map((prof) => {
      const hadNegativeBudget = prof.budget < 0;
      const playerIds = hadNegativeBudget
        ? []
        : prev.rosters.filter((r) => r.userId === prof.id && r.isLinedUp).map((r) => r.playerId);
      const coachEntry = prev.coachRosters.find((c) => c.userId === prof.id);
      const coachTeamShort = coachEntry ? cMap.get(coachEntry.coachId)?.teamShort ?? null : null;
      return {
        matchdayId: mdId,
        userId: prof.id,
        playerIds,
        captainPlayerId: hadNegativeBudget ? null : prev.captains[prof.id] ?? null,
        activeBenchPlayerId: hadNegativeBudget ? null : prev.activeBench[prof.id] ?? null,
        coachTeamShort: hadNegativeBudget ? null : coachTeamShort,
        hadNegativeBudget,
      };
    });
  };

  const simulateStartMatchday = (): ActionResult => {
    const currentMd = state.matchdays.find((m) => m.roundNumber === state.currentRound);
    if (!currentMd) return { ok: false, message: "No hay jornada activa." };
    if (currentMd.status !== "upcoming") {
      return { ok: false, message: `La Jornada ${currentMd.roundNumber} ya no está pendiente.` };
    }

    updateActiveLeague((prev) => {
      const md = prev.matchdays.find((m) => m.roundNumber === prev.currentRound);
      if (!md) return prev;
      const snapshots = buildSnapshotsForMatchday(prev, md.id);

      return {
        ...prev,
        matchdays: prev.matchdays.map((m) => (m.id === md.id ? { ...m, status: "live" } : m)),
        lineupSnapshots: [
          ...prev.lineupSnapshots.filter((s) => s.matchdayId !== md.id),
          ...snapshots,
        ],
        activities: [
          {
            id: uid("act"),
            timestamp: prev.simulatedDate,
            type: "matchday",
            title: `Inicio Jornada ${md.roundNumber} — Alineaciones bloqueadas`,
            description: "Alineaciones, capitanes y suplentes activos congelados para esta jornada.",
          },
          ...prev.activities,
        ],
      };
    });
    return { ok: true, message: `Jornada ${state.currentRound} iniciada.` };
  };

  const buildPlayoffStageFixtures = (
    stage: "quarterfinal" | "semifinal" | "final",
    roundNumber: number,
    mdId: string,
    pairs: [string, string][],
    leg: 1 | 2
  ): H2HFixture[] =>
    pairs.map(([home, away], i) => ({
      id: `fix_${mdId}_${i + 1}`,
      matchdayId: mdId,
      roundNumber,
      homeUserId: leg === 1 ? home : away,
      awayUserId: leg === 1 ? away : home,
      homeScore: null,
      awayScore: null,
      stage,
      leg,
      tieId: `${stage}_${i + 1}`,
    }));

  const launchPlayoffBracketFromState = (
    prev: LeagueState,
    rostersAfterDraft: RosterEntry[],
    picks: DraftPick[]
  ): LeagueState => {
    const pMap = new Map(prev.players.map((p) => [p.id, p]));
    const seeding = prev.playoffs.seeding;
    const structure = calculatePlayoffStructure(seeding.length, true);

    const linedUpRosters = rostersAfterDraft.map((r) => ({ ...r, isLinedUp: false }));
    const nextCaptains = { ...prev.captains };
    const nextActiveBench = { ...prev.activeBench };

    for (const uidVal of seeding) {
      const userRoster = linedUpRosters.filter((r) => r.userId === uidVal);
      const selected = autoAssignValidLineup(
        userRoster,
        pMap,
        "4-3-3",
        prev.settings.maxSameClubInLineup
      );
      for (const r of userRoster) {
        r.isLinedUp = selected.has(r.playerId);
      }
      nextCaptains[uidVal] = Array.from(selected)[0] ?? null;
      nextActiveBench[uidVal] = userRoster.find((r) => !r.isLinedUp)?.playerId ?? null;
    }

    const startRound = structure.startRound;
    const mdId = `md_${prev.id}_${startRound}`;
    const firstMd: Matchday = {
      id: mdId,
      roundNumber: startRound,
      startTime: addDays(prev.simulatedDate, 3),
      status: "upcoming",
      isPlayoff: true,
      statsByPlayer: {},
    };

    // Calcular Byes y emparejamientos iniciales
    const qualified = seeding.slice(0, structure.bracketSize);
    const byes = qualified.slice(0, structure.byesCount);
    const playing = qualified.slice(structure.byesCount);
    const pairs: [string, string][] = [];
    for (let i = 0; i < Math.floor(playing.length / 2); i++) {
      pairs.push([playing[i], playing[playing.length - 1 - i]]);
    }

    const firstFixtures = buildPlayoffStageFixtures(structure.firstStage, startRound, mdId, pairs, 1);

    // Publicar 10 jugadores no elegidos en el Draft en el mercado libre (se puede fichar libres durante la 1ª eliminatoria)
    const ownedAfterDraft = new Set(linedUpRosters.map((r) => r.playerId));
    const freeAfterDraft = prev.players
      .filter((p) => !ownedAfterDraft.has(p.id))
      .sort((a, b) => b.marketValue - a.marketValue);
    const playoffMarketListings: MarketListing[] = freeAfterDraft.slice(0, 10).map((p, i) => ({
      id: uid(`ml_po_${i}`),
      playerId: p.id,
      listedAt: prev.simulatedDate,
      expiresAt: addHours(prev.simulatedDate, 24),
      basePrice: p.marketValue,
    }));

    return {
      ...prev,
      currentRound: startRound,
      rosters: linedUpRosters,
      captains: nextCaptains,
      activeBench: nextActiveBench,
      marketListings: playoffMarketListings,
      marketBids: [],
      matchdays: [...prev.matchdays.filter((m) => m.roundNumber < startRound), firstMd],
      fixtures: [...prev.fixtures.filter((f) => f.roundNumber < startRound), ...firstFixtures],
      playoffs: {
        ...prev.playoffs,
        stage: structure.firstStage,
        byes,
        currentLeg: 1,
        draftPicks: picks,
      },
      activities: [
        {
          id: uid("act"),
          timestamp: prev.simulatedDate,
          type: "playoffs",
          title: `Draft completado — ${structure.firstStage === "quarterfinal" ? "Cuartos" : "Semifinales"} (Ida · J${startRound})`,
          description:
            byes.length > 0
              ? `Eliminatorias a ida y vuelta activadas. ${byes.length} clasificado(s) pasan exentos (Bye) a la siguiente ronda.`
              : "Eliminatorias a doble partido (ida y vuelta) listas.",
        },
        ...prev.activities,
      ],
    };
  };

  const simulateEndMatchday = (): ActionResult => {
    const currentMd = state.matchdays.find((m) => m.roundNumber === state.currentRound);
    if (!currentMd || currentMd.status === "finished") {
      return { ok: false, message: "No hay jornada activa para finalizar." };
    }

    updateActiveLeague((prev) => {
      const md = prev.matchdays.find((m) => m.roundNumber === prev.currentRound);
      if (!md) return prev;

      let snapshots = prev.lineupSnapshots.filter((s) => s.matchdayId === md.id);
      const otherSnapshots = prev.lineupSnapshots.filter((s) => s.matchdayId !== md.id);
      if (snapshots.length === 0) {
        snapshots = buildSnapshotsForMatchday(prev, md.id);
      }

      // 1. Estadísticas base y actualización de valores de mercado
      const statsByPlayer: Record<string, PlayerMatchStat> = {};
      const nextPlayers = prev.players.map((pl) => {
        const stat = simulatePlayerStat(pl);
        statsByPlayer[pl.id] = stat;
        const newVal = calculateNewMarketValue(pl.marketValue, stat.points);
        const played = stat.minutesPlayed > 0;
        const prevStats = pl.seasonStats;
        return {
          ...pl,
          previousMarketValue: pl.marketValue,
          marketValue: newVal,
          lastPoints: stat.points,
          totalPoints: pl.totalPoints + stat.points,
          seasonStats: {
            matchesPlayed: prevStats.matchesPlayed + (played ? 1 : 0),
            minutesPlayed: prevStats.minutesPlayed + stat.minutesPlayed,
            goals: prevStats.goals + stat.goals,
            assists: prevStats.assists + stat.assists,
            cleanSheets:
              prevStats.cleanSheets +
              (stat.cleanSheet && (pl.position === "GK" || pl.position === "DEF") && stat.minutesPlayed >= 60
                ? 1
                : 0),
            yellowCards: prevStats.yellowCards + (stat.yellowCard ? 1 : 0),
            redCards: prevStats.redCards + (stat.redCard ? 1 : 0),
            ratingSum: Math.round((prevStats.ratingSum + (played ? stat.rating : 0)) * 10) / 10,
            bestRoundPoints: Math.max(prevStats.bestRoundPoints, stat.points),
          },
          priceHistory: [...pl.priceHistory, { round: md.roundNumber + 1, value: newVal }],
        };
      });

      const pMap = new Map(nextPlayers.map((p) => [p.id, p]));

      // 2. Puntuación total por usuario aplicando todos los multiplicadores configurados
      const scoreByUser = new Map<string, number>();
      for (const snap of snapshots) {
        if (snap.hadNegativeBudget) {
          scoreByUser.set(snap.userId, 0);
          continue;
        }
        let total = 0;
        for (const pid of snap.playerIds) {
          const pl = pMap.get(pid);
          const stat = statsByPlayer[pid];
          if (!pl || !stat) continue;
          total += applyScoreMultipliers(
            stat.points,
            {
              position: pl.position,
              isCaptain: snap.captainPlayerId === pid,
              hasCoachSynergy: Boolean(snap.coachTeamShort && snap.coachTeamShort === pl.teamShort),
              teamWonRealMatch: Boolean(stat.teamWonRealMatch),
              isActiveBench: false,
            },
            prev.settings
          );
        }
        if (prev.settings.activeBenchEnabled && snap.activeBenchPlayerId) {
          const bPl = pMap.get(snap.activeBenchPlayerId);
          const bStat = statsByPlayer[snap.activeBenchPlayerId];
          if (bPl && bStat) {
            total += applyScoreMultipliers(
              bStat.points,
              {
                position: bPl.position,
                isCaptain: false,
                hasCoachSynergy: Boolean(snap.coachTeamShort && snap.coachTeamShort === bPl.teamShort),
                teamWonRealMatch: Boolean(bStat.teamWonRealMatch),
                isActiveBench: true,
              },
              prev.settings
            );
          }
        }
        scoreByUser.set(snap.userId, roundScore(total, prev.settings.allowDecimals));
      }

      // 3. Resolver duelos y primas
      const prizeByUser = new Map<string, number>();
      prev.profiles.forEach((p) => {
        const pts = scoreByUser.get(p.id) ?? 0;
        prizeByUser.set(p.id, Math.round(Math.max(0, pts) * prev.settings.prizePerPoint));
      });

      const resolvedFixtures = prev.fixtures.map((f) => {
        if (f.matchdayId !== md.id) return f;
        const homeScore = scoreByUser.get(f.homeUserId) ?? 0;
        const awayScore = scoreByUser.get(f.awayUserId) ?? 0;
        if (homeScore > awayScore) {
          prizeByUser.set(f.homeUserId, (prizeByUser.get(f.homeUserId) ?? 0) + prev.settings.prizeH2HWin);
        } else if (awayScore > homeScore) {
          prizeByUser.set(f.awayUserId, (prizeByUser.get(f.awayUserId) ?? 0) + prev.settings.prizeH2HWin);
        }
        return { ...f, homeScore, awayScore };
      });

      const nextProfiles = prev.profiles.map((p) => ({
        ...p,
        budget: p.budget + (prizeByUser.get(p.id) ?? 0),
      }));

      const nextMatchdays = prev.matchdays.map((m) =>
        m.id === md.id ? { ...m, status: "finished" as const, statsByPlayer } : m
      );

      const structure = calculatePlayoffStructure(prev.profiles.length, prev.settings.playoffsEnabled);
      let nextRound = prev.currentRound;
      let nextPlayoffs = { ...prev.playoffs };
      const extraFixtures: H2HFixture[] = [];
      const extraEvents: ActivityEvent[] = [
        {
          id: uid("act"),
          timestamp: addDays(prev.simulatedDate, 2),
          type: "matchday",
          title: `Jornada ${md.roundNumber} finalizada`,
          description: "Notas, multiplicadores, duelos 1v1, primas y valores de mercado actualizados.",
        },
      ];

      // 4. Siguiente jornada (Regular vs Playoffs a Ida y Vuelta)
      if (!md.isPlayoff) {
        if (md.roundNumber < structure.regularSeasonEndRound) {
          nextRound = md.roundNumber + 1;
          const nextMdId = `md_${prev.id}_${nextRound}`;
          nextMatchdays.push({
            id: nextMdId,
            roundNumber: nextRound,
            startTime: addDays(prev.simulatedDate, 7),
            status: "upcoming",
            isPlayoff: false,
            statsByPlayer: {},
          });
          const pairs = generateRoundRobinPairs(
            prev.profiles.map((p) => p.id),
            nextRound
          );
          pairs.forEach(([home, away], i) => {
            extraFixtures.push({
              id: `fix_${nextMdId}_${i + 1}`,
              matchdayId: nextMdId,
              roundNumber: nextRound,
              homeUserId: home,
              awayUserId: away,
              homeScore: null,
              awayScore: null,
              stage: "regular",
            });
          });
        } else if (prev.settings.playoffsEnabled) {
          const finalStandings = computeStandings(nextProfiles, resolvedFixtures, prev.rosters, nextPlayers);
          const seeding = finalStandings.map((s) => s.userId);
          nextPlayoffs = {
            stage: "franchise",
            seeding,
            byes: [],
            currentLeg: 1,
            franchiseSelections: Object.fromEntries(seeding.map((id) => [id, []])),
            franchiseConfirmed: Object.fromEntries(
              seeding.map((id, i) => [id, getFranchiseSlotsForSeed(i) === 0])
            ),
            draftOrder: seeding,
            draftRound: 1,
            draftPickIndex: 0,
            draftTargetSquadSize: 11,
            draftPicks: [],
            championUserId: null,
          };
          extraEvents.unshift({
            id: uid("act"),
            timestamp: addDays(prev.simulatedDate, 2),
            type: "playoffs",
            title: "¡Comienza la Fase de Playoffs!",
            description: "Liga regular completada. Selección de Jugadores Franquicia abierta.",
          });
        }
      } else {
        // Playoffs a Ida y Vuelta (2 jornadas por ronda)
        const stageFixtures = resolvedFixtures.filter((f) => f.matchdayId === md.id);
        const currentStage = prev.playoffs.stage;

        if (prev.playoffs.currentLeg === 1 && (currentStage === "quarterfinal" || currentStage === "semifinal" || currentStage === "final")) {
          // Crear partido de Vuelta
          nextRound = md.roundNumber + 1;
          const nextMdId = `md_${prev.id}_${nextRound}`;
          nextMatchdays.push({
            id: nextMdId,
            roundNumber: nextRound,
            startTime: addDays(prev.simulatedDate, 7),
            status: "upcoming",
            isPlayoff: true,
            statsByPlayer: {},
          });
          const leg2Fixtures: H2HFixture[] = stageFixtures.map((f, i) => ({
            id: `fix_${nextMdId}_${i + 1}`,
            matchdayId: nextMdId,
            roundNumber: nextRound,
            homeUserId: f.awayUserId,
            awayUserId: f.homeUserId,
            homeScore: null,
            awayScore: null,
            stage: currentStage,
            leg: 2,
            tieId: f.tieId,
          }));
          extraFixtures.push(...leg2Fixtures);
          nextPlayoffs = { ...prev.playoffs, currentLeg: 2 };
        } else {
          // Fin de Vuelta -> calcular ganadores por suma de Ida + Vuelta (desempate: mejor seed)
          const seedIndex = (id: string) => {
            const idx = prev.playoffs.seeding.indexOf(id);
            return idx === -1 ? 99 : idx;
          };
          const allStageFixtures = resolvedFixtures.filter((f) => f.stage === currentStage);
          const tieIds = [...new Set(allStageFixtures.map((f) => f.tieId ?? f.id))];
          const winners: string[] = [];

          for (const tid of tieIds) {
            const legs = allStageFixtures.filter((f) => (f.tieId ?? f.id) === tid);
            const totals = new Map<string, number>();
            for (const l of legs) {
              totals.set(l.homeUserId, (totals.get(l.homeUserId) ?? 0) + (l.homeScore ?? 0));
              totals.set(l.awayUserId, (totals.get(l.awayUserId) ?? 0) + (l.awayScore ?? 0));
            }
            const [uA, uB] = Array.from(totals.keys());
            const sA = totals.get(uA) ?? 0;
            const sB = totals.get(uB) ?? 0;
            if (sA > sB) winners.push(uA);
            else if (sB > sA) winners.push(uB);
            else winners.push(seedIndex(uA) < seedIndex(uB) ? uA : uB);
          }

          if (currentStage === "quarterfinal") {
            // Combinar exentos (Byes) + ganadores de Cuartos ordenados por seed
            const semiPool = [...prev.playoffs.byes, ...winners].sort(
              (a, b) => seedIndex(a) - seedIndex(b)
            );
            const semiPairs: [string, string][] = [];
            for (let i = 0; i < Math.floor(semiPool.length / 2); i++) {
              semiPairs.push([semiPool[i], semiPool[semiPool.length - 1 - i]]);
            }
            nextRound = md.roundNumber + 1;
            const nextMdId = `md_${prev.id}_${nextRound}`;
            nextMatchdays.push({
              id: nextMdId,
              roundNumber: nextRound,
              startTime: addDays(prev.simulatedDate, 7),
              status: "upcoming",
              isPlayoff: true,
              statsByPlayer: {},
            });
            extraFixtures.push(...buildPlayoffStageFixtures("semifinal", nextRound, nextMdId, semiPairs, 1));
            nextPlayoffs = { ...prev.playoffs, stage: "semifinal", currentLeg: 1, byes: [] };
          } else if (currentStage === "semifinal" && winners.length >= 2) {
            nextRound = md.roundNumber + 1;
            const nextMdId = `md_${prev.id}_${nextRound}`;
            nextMatchdays.push({
              id: nextMdId,
              roundNumber: nextRound,
              startTime: addDays(prev.simulatedDate, 7),
              status: "upcoming",
              isPlayoff: true,
              statsByPlayer: {},
            });
            extraFixtures.push(
              ...buildPlayoffStageFixtures("final", nextRound, nextMdId, [[winners[0], winners[1]]], 1)
            );
            nextPlayoffs = { ...prev.playoffs, stage: "final", currentLeg: 1 };
          } else if (currentStage === "final" && winners.length >= 1) {
            const champ = nextProfiles.find((p) => p.id === winners[0]);
            nextPlayoffs = { ...prev.playoffs, stage: "champion", championUserId: winners[0] };
            extraEvents.unshift({
              id: uid("act"),
              timestamp: addDays(prev.simulatedDate, 2),
              type: "playoffs",
              title: `¡${champ?.teamName ?? "Campeón"} gana ${prev.name}!`,
              description: `${champ?.username ?? "El campeón"} se proclama vencedor tras la Final a ida y vuelta.`,
            });
          }
        }
      }

      return {
        ...prev,
        simulatedDate: addDays(prev.simulatedDate, 2),
        currentRound: nextRound,
        profiles: nextProfiles,
        players: nextPlayers,
        matchdays: nextMatchdays,
        fixtures: [...resolvedFixtures, ...extraFixtures],
        lineupSnapshots: [...otherSnapshots, ...snapshots],
        playoffs: nextPlayoffs,
        activities: [...extraEvents, ...prev.activities],
      };
    });

    return { ok: true, message: `Jornada ${state.currentRound} finalizada con multiplicadores y 1v1.` };
  };

  const jumpToPlayoffs = (): ActionResult => {
    if (!state.settings.playoffsEnabled) {
      return { ok: false, message: "Los Playoffs están desactivados en la configuración de esta liga." };
    }
    if (mode === "supabase") {
      void startPlayoffsAction(state.id).then(() => refreshFromSupabase(state.id));
      return { ok: true, message: "Iniciando Playoffs y repartiendo Seeding en Supabase..." };
    }
    updateActiveLeague((prev) => {
      const currentStandings = computeStandings(prev.profiles, prev.fixtures, prev.rosters, prev.players);
      const seeding = currentStandings.map((s) => s.userId);
      const structure = calculatePlayoffStructure(seeding.length, true);

      const nextProfiles = prev.profiles.map((p) => ({
        ...p,
        playoffLocksRemaining: getPlayoffLocksForSeed(seeding.indexOf(p.id)),
      }));

      return {
        ...prev,
        currentRound: structure.regularSeasonEndRound,
        profiles: nextProfiles,
        playoffs: {
          stage: "franchise",
          seeding,
          byes: seeding.slice(0, structure.byesCount),
          currentLeg: 1,
          franchiseSelections: Object.fromEntries(seeding.map((id) => [id, []])),
          franchiseConfirmed: Object.fromEntries(
            seeding.map((id, i) => [id, getFranchiseSlotsForSeed(i) === 0])
          ),
          draftOrder: seeding,
          draftRound: 1,
          draftPickIndex: 0,
          draftTargetSquadSize: 11,
          draftPicks: [],
          championUserId: null,
        },
        activities: [
          {
            id: uid("act"),
            timestamp: prev.simulatedDate,
            type: "playoffs",
            title: `Salto Sandbox → Playoffs (J${structure.startRound}–J38 a ida y vuelta)`,
            description: `${structure.rounds} rondas eliminatorias (${structure.totalMatchdays} jornadas). ${
              structure.byesCount > 0 ? `${structure.byesCount} exento(s) en 1ª ronda.` : "Sin exentos."
            }`,
          },
          ...prev.activities,
        ],
      };
    });
    return { ok: true, message: "Fase de Playoffs activada (Selección de Jugadores Franquicia)." };
  };

  // --- PLAYOFFS & DRAFT ---

  const toggleFranchisePlayer = (userId: string, playerId: string): ActionResult => {
    const seedIdx = state.playoffs.seeding.indexOf(userId);
    const maxSlots = getFranchiseSlotsForSeed(seedIdx);
    if (maxSlots === 0) return { ok: false, message: "Este clasificado no dispone de Jugadores Franquicia." };
    const current = state.playoffs.franchiseSelections[userId] ?? [];
    const exists = current.includes(playerId);
    if (!exists && current.length >= maxSlots) {
      return { ok: false, message: `Máximo ${maxSlots} jugador(es) franquicia.` };
    }
    updateActiveLeague((prev) => ({
      ...prev,
      playoffs: {
        ...prev.playoffs,
        franchiseSelections: {
          ...prev.playoffs.franchiseSelections,
          [userId]: exists ? current.filter((id) => id !== playerId) : [...current, playerId],
        },
      },
    }));
    if (mode === "supabase") {
      void toggleFranchisePlayerAction(state.id, playerId).then(() =>
        refreshFromSupabase(state.id)
      );
    }
    return { ok: true, message: exists ? "Retirado de franquicia." : "Blindado como Franquicia." };
  };

  const confirmFranchiseSelection = (userId: string) => {
    updateActiveLeague((prev) => ({
      ...prev,
      playoffs: {
        ...prev.playoffs,
        franchiseConfirmed: { ...prev.playoffs.franchiseConfirmed, [userId]: true },
      },
    }));
    if (mode === "supabase") {
      void confirmFranchiseSelectionAction(state.id).then(() => refreshFromSupabase(state.id));
    }
  };

  const startDraftPhase = (): ActionResult => {
    if (mode === "supabase") {
      void startDraftPhaseAction(state.id).then(() => refreshFromSupabase(state.id));
      return { ok: true, message: "Abriendo Sala de Draft en tiempo real en Supabase..." };
    }
    updateActiveLeague((prev) => {
      const pMap = new Map(prev.players.map((p) => [p.id, p]));
      const seeding = prev.playoffs.seeding;
      const finalSelections: Record<string, string[]> = { ...prev.playoffs.franchiseSelections };

      seeding.forEach((uidVal, idx) => {
        const slots = getFranchiseSlotsForSeed(idx);
        const chosen = [...(finalSelections[uidVal] ?? [])];
        if (chosen.length < slots) {
          const userPlayers = prev.rosters
            .filter((r) => r.userId === uidVal && !chosen.includes(r.playerId))
            .sort((a, b) => (pMap.get(b.playerId)?.marketValue ?? 0) - (pMap.get(a.playerId)?.marketValue ?? 0));
          while (chosen.length < slots && userPlayers.length > 0) {
            const next = userPlayers.shift();
            if (next) chosen.push(next.playerId);
          }
        }
        finalSelections[uidVal] = chosen;
      });

      const keptRosters: RosterEntry[] = [];
      for (const uidVal of seeding) {
        for (const pid of finalSelections[uidVal] ?? []) {
          const pl = pMap.get(pid);
          if (!pl) continue;
          keptRosters.push({
            id: uid("r_fran"),
            userId: uidVal,
            playerId: pid,
            isLinedUp: true,
            clauseLockedUntil: addDays(prev.simulatedDate, prev.settings.clauseLockDays),
            isPlayoffProtected: true,
            secretClause: calculateInitialClause(pl.marketValue, pl.marketValue),
          });
        }
      }

      return {
        ...prev,
        rosters: keptRosters,
        marketListings: [],
        marketBids: [],
        clauseOffers: [],
        playoffs: {
          ...prev.playoffs,
          stage: "draft",
          franchiseSelections: finalSelections,
          franchiseConfirmed: Object.fromEntries(seeding.map((id) => [id, true])),
          draftRound: 1,
          draftPickIndex: 0,
          draftPicks: [],
        },
      };
    });
    return { ok: true, message: "Sala de Draft abierta." };
  };

  const findNextPendingPickIndex = (
    seeding: string[],
    startIdx: number,
    rosters: RosterEntry[],
    targetSize: number
  ): number | null => {
    const maxAttempts = seeding.length * (targetSize + 2);
    for (let i = startIdx; i < maxAttempts; i++) {
      const { userId } = getDraftPickerForPick(seeding, i);
      if (rosters.filter((r) => r.userId === userId).length < targetSize) return i;
    }
    return null;
  };

  const makeDraftPick = (playerId: string): ActionResult => {
    if (state.playoffs.stage !== "draft") return { ok: false, message: "El Draft no está activo." };
    if (mode === "supabase") {
      void makeDraftPickAction(state.id, playerId).then(() => refreshFromSupabase(state.id));
      return { ok: true, message: "Registrando elección en la Sala de Draft..." };
    }
    if (state.rosters.some((r) => r.playerId === playerId)) {
      return { ok: false, message: "Jugador ya elegido." };
    }
    const player = playerMap.get(playerId);
    if (!player) return { ok: false, message: "Jugador no encontrado." };

    updateActiveLeague((prev) => {
      const nextIdx = findNextPendingPickIndex(
        prev.playoffs.seeding,
        prev.playoffs.draftPickIndex,
        prev.rosters,
        prev.playoffs.draftTargetSquadSize
      );
      if (nextIdx === null) return prev;
      const { round, userId } = getDraftPickerForPick(prev.playoffs.seeding, nextIdx);
      const nextRosters = [
        ...prev.rosters,
        {
          id: uid("r_draft"),
          userId,
          playerId,
          isLinedUp: false,
          clauseLockedUntil: null,
          isPlayoffProtected: false,
          secretClause: calculateInitialClause(player.marketValue, player.marketValue),
        },
      ];
      const nextPicks: DraftPick[] = [
        ...prev.playoffs.draftPicks,
        { pickNumber: prev.playoffs.draftPicks.length + 1, round, userId, playerId },
      ];
      const followingIdx = findNextPendingPickIndex(
        prev.playoffs.seeding,
        nextIdx + 1,
        nextRosters,
        prev.playoffs.draftTargetSquadSize
      );
      if (followingIdx === null) {
        return launchPlayoffBracketFromState(prev, nextRosters, nextPicks);
      }
      const nextTurn = getDraftPickerForPick(prev.playoffs.seeding, followingIdx);
      return {
        ...prev,
        rosters: nextRosters,
        playoffs: {
          ...prev.playoffs,
          draftPickIndex: followingIdx,
          draftRound: nextTurn.round,
          draftPicks: nextPicks,
        },
      };
    });
    return { ok: true, message: `${player.shortName} elegido en el Draft.` };
  };

  const chooseBestAutoPickPlayer = (userId: string, rosters: RosterEntry[], players: Player[]): Player | null => {
    const owned = new Set(rosters.map((r) => r.playerId));
    const available = players.filter((p) => !owned.has(p.id)).sort((a, b) => b.marketValue - a.marketValue);
    if (available.length === 0) return null;
    const pMap = new Map(players.map((p) => [p.id, p]));
    const myCounts: Record<Position, number> = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
    rosters.filter((r) => r.userId === userId).forEach((r) => {
      const pos = pMap.get(r.playerId)?.position;
      if (pos) myCounts[pos] += 1;
    });
    const target: Record<Position, number> = { GK: 1, DEF: 4, MID: 3, FWD: 3 };
    const needed = (["GK", "DEF", "MID", "FWD"] as Position[]).filter((pos) => myCounts[pos] < target[pos]);
    return available.find((p) => needed.includes(p.position)) ?? available[0];
  };

  const autoPickCurrentTurn = (): ActionResult => {
    if (state.playoffs.stage !== "draft") return { ok: false, message: "El Draft no está activo." };
    if (mode === "supabase") {
      void autoPickCurrentTurnAction(state.id).then(() => refreshFromSupabase(state.id));
      return { ok: true, message: "Ejecutando auto-pick en servidor..." };
    }
    const idx = findNextPendingPickIndex(
      state.playoffs.seeding,
      state.playoffs.draftPickIndex,
      state.rosters,
      state.playoffs.draftTargetSquadSize
    );
    if (idx === null) return { ok: false, message: "El Draft ya terminó." };
    const { userId } = getDraftPickerForPick(state.playoffs.seeding, idx);
    const chosen = chooseBestAutoPickPlayer(userId, state.rosters, state.players);
    return chosen ? makeDraftPick(chosen.id) : { ok: false, message: "Sin jugadores disponibles." };
  };

  const autoCompleteDraft = (): ActionResult => {
    if (state.playoffs.stage !== "draft") return { ok: false, message: "El Draft no está activo." };
    updateActiveLeague((prev) => {
      let rosters = [...prev.rosters];
      const picks = [...prev.playoffs.draftPicks];
      let cursor = prev.playoffs.draftPickIndex;

      while (true) {
        const nextIdx = findNextPendingPickIndex(
          prev.playoffs.seeding,
          cursor,
          rosters,
          prev.playoffs.draftTargetSquadSize
        );
        if (nextIdx === null) break;
        const { round, userId } = getDraftPickerForPick(prev.playoffs.seeding, nextIdx);
        const chosen = chooseBestAutoPickPlayer(userId, rosters, prev.players);
        if (!chosen) break;
        rosters.push({
          id: uid("r_auto"),
          userId,
          playerId: chosen.id,
          isLinedUp: false,
          clauseLockedUntil: null,
          isPlayoffProtected: false,
          secretClause: calculateInitialClause(chosen.marketValue, chosen.marketValue),
        });
        picks.push({ pickNumber: picks.length + 1, round, userId, playerId: chosen.id, isAutoPick: true });
        cursor = nextIdx + 1;
      }
      return launchPlayoffBracketFromState(prev, rosters, picks);
    });
    return { ok: true, message: "Draft completado. ¡Eliminatorias a ida y vuelta listas!" };
  };

  const toggleWatchlist = (playerId: string): boolean => {
    const exists = (state.watchlists[state.activeUserId] ?? []).includes(playerId);
    updateActiveLeague((prev) => {
      const list = prev.watchlists[prev.activeUserId] ?? [];
      return {
        ...prev,
        watchlists: {
          ...prev.watchlists,
          [prev.activeUserId]: list.includes(playerId)
            ? list.filter((id) => id !== playerId)
            : [...list, playerId],
        },
      };
    });
    if (mode === "supabase") {
      void toggleWatchlistAction(state.id, "player", playerId);
    }
    return !exists;
  };

  const toggleCoachWatchlist = (coachId: string): boolean => {
    const exists = (state.coachWatchlists?.[state.activeUserId] ?? []).includes(coachId);
    updateActiveLeague((prev) => {
      const list = prev.coachWatchlists?.[prev.activeUserId] ?? [];
      return {
        ...prev,
        coachWatchlists: {
          ...(prev.coachWatchlists ?? {}),
          [prev.activeUserId]: list.includes(coachId)
            ? list.filter((id) => id !== coachId)
            : [...list, coachId],
        },
      };
    });
    if (mode === "supabase") {
      void toggleWatchlistAction(state.id, "coach", coachId);
    }
    return !exists;
  };

  const value: LeagueContextValue = {
    leagues: effectiveLeagues,
    activeLeagueId: state.id,
    state,
    mode,
    supabaseAuthenticated,
    supabaseCatalog,
    refreshFromSupabase,
    activeUser,
    standings,
    playerMap,
    coachMap,
    profileMap,
    switchLeague,
    joinLeagueByCode,
    createLeague,
    updateLeagueSettings,
    setActiveUser,
    resetSandbox,
    simulateDailyMarketUpdate,
    simulateStartMatchday,
    simulateEndMatchday,
    jumpToPlayoffs,
    setFormation,
    toggleLineupPlayer,
    setCaptain,
    setActiveBench,
    raiseClause,
    sellPlayerToMarket,
    toggleListPlayerForSale,
    acceptComputerOffer,
    sendSaleOffer,
    togglePlayoffLock,
    placeCoachMarketBid,
    cancelCoachMarketBid,
    releaseCoach,
    raiseCoachClause,
    attemptCoachClausulazo,
    placeMarketBid,
    cancelMarketBid,
    attemptClausulazo,
    respondToOffer,
    toggleFranchisePlayer,
    confirmFranchiseSelection,
    startDraftPhase,
    makeDraftPick,
    autoPickCurrentTurn,
    autoCompleteDraft,
    toggleWatchlist,
    toggleCoachWatchlist,
  };

  return <LeagueContext.Provider value={value}>{children}</LeagueContext.Provider>;
}

export function useLeague() {
  const ctx = useContext(LeagueContext);
  if (!ctx) throw new Error("useLeague debe usarse dentro de LeagueProvider");
  return ctx;
}
