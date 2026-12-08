"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FastForward,
  Flag,
  Play,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { H2HFixture, Position } from "@/lib/types";
import {
  calculatePlayoffStructure,
  formatFantasyScore,
  getDraftPickerForPick,
  getFranchiseSlotsForSeed,
} from "@/lib/rules";
import { formatEuros } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";

export default function PlayoffsPage() {
  const {
    state,
    mode,
    activeUser,
    playerMap,
    profileMap,
    refreshFromSupabase,
    jumpToPlayoffs,
    toggleFranchisePlayer,
    confirmFranchiseSelection,
    startDraftPhase,
    makeDraftPick,
    autoPickCurrentTurn,
    autoCompleteDraft,
    simulateEndMatchday,
  } = useLeague();

  const [search, setSearch] = useState("");
  const [posFilter, setPosFilter] = useState<Position | "ALL">("ALL");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const autoPickFiredRef = useRef<string | null>(null);

  // Suscripción Supabase Realtime para la Sala de Draft y cambios de estado de Playoffs
  useEffect(() => {
    if (mode !== "supabase" || !isSupabaseConfigured() || !state.id) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`playoffs_draft_${state.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "draft_state",
          filter: `league_id=eq.${state.id}`,
        },
        () => {
          void refreshFromSupabase(state.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "draft_picks",
          filter: `league_id=eq.${state.id}`,
        },
        () => {
          void refreshFromSupabase(state.id);
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === "SUBSCRIBED");
      });

    return () => {
      setRealtimeLive(false);
      void supabase.removeChannel(channel);
    };
  }, [mode, state.id, refreshFromSupabase]);

  // Temporizador de 60s por turno en el Draft (dispara auto-pick al llegar a 0s)
  useEffect(() => {
    if (state.playoffs.stage !== "draft" || !state.playoffs.turnExpiresAt) {
      setSecondsLeft(null);
      return;
    }
    const targetMs = new Date(state.playoffs.turnExpiresAt).getTime();
    const turnKey = `${state.playoffs.draftPickIndex}_${state.playoffs.turnExpiresAt}`;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && mode === "supabase" && autoPickFiredRef.current !== turnKey) {
        autoPickFiredRef.current = turnKey;
        const res = autoPickCurrentTurn();
        setFeedback(res.message);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [
    state.playoffs.stage,
    state.playoffs.turnExpiresAt,
    state.playoffs.draftPickIndex,
    mode,
    autoPickCurrentTurn,
  ]);

  const playoffs = state.playoffs;
  const structure = calculatePlayoffStructure(
    state.profiles.length,
    state.settings.playoffsEnabled
  );

  const ownedPlayerIds = useMemo(
    () => new Set(state.rosters.map((r) => r.playerId)),
    [state.rosters]
  );

  const availableDraftPlayers = useMemo(() => {
    return state.players
      .filter((p) => !ownedPlayerIds.has(p.id))
      .filter((p) => (posFilter === "ALL" ? true : p.position === posFilter))
      .filter((p) =>
        search.trim()
          ? p.name.toLowerCase().includes(search.toLowerCase()) ||
            p.teamName.toLowerCase().includes(search.toLowerCase())
          : true
      )
      .sort((a, b) => b.marketValue - a.marketValue);
  }, [state.players, ownedPlayerIds, posFilter, search]);

  const currentTurn = useMemo(() => {
    if (playoffs.stage !== "draft" || playoffs.seeding.length === 0) return null;
    return getDraftPickerForPick(playoffs.seeding, playoffs.draftPickIndex);
  }, [playoffs.stage, playoffs.seeding, playoffs.draftPickIndex]);

  const qfFixtures = state.fixtures.filter((f) => f.stage === "quarterfinal");
  const sfFixtures = state.fixtures.filter((f) => f.stage === "semifinal");
  const finalFixtures = state.fixtures.filter((f) => f.stage === "final");

  const renderBracketMatch = (f: H2HFixture) => {
    const home = profileMap.get(f.homeUserId);
    const away = profileMap.get(f.awayUserId);
    if (!home || !away) return null;
    const finished = f.homeScore !== null && f.awayScore !== null;
    const homeWon = finished && (f.homeScore ?? 0) >= (f.awayScore ?? 0);
    const awayWon = finished && (f.awayScore ?? 0) > (f.homeScore ?? 0);

    return (
      <div
        key={f.id}
        className="rounded-md border border-slate-200 bg-white divide-y divide-slate-100 text-xs"
      >
        <div
          className={`flex items-center justify-between px-3 py-2.5 ${
            homeWon ? "bg-emerald-50/70 font-semibold" : ""
          }`}
        >
          <span className="truncate text-slate-900">
            <span className="mr-1.5 text-[10px] font-bold text-slate-400 tabular-nums">
              #{playoffs.seeding.indexOf(home.id) + 1}
            </span>
            {home.teamName}
          </span>
          <span className="font-bold text-slate-900 tabular-nums">
            {formatFantasyScore(f.homeScore, state.settings.allowDecimals)}
          </span>
        </div>
        <div
          className={`flex items-center justify-between px-3 py-2.5 ${
            awayWon ? "bg-emerald-50/70 font-semibold" : ""
          }`}
        >
          <span className="truncate text-slate-900">
            <span className="mr-1.5 text-[10px] font-bold text-slate-400 tabular-nums">
              #{playoffs.seeding.indexOf(away.id) + 1}
            </span>
            {away.teamName}
          </span>
          <span className="font-bold text-slate-900 tabular-nums">
            {formatFantasyScore(f.awayScore, state.settings.allowDecimals)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {structure.enabled
              ? `Playoffs Dinámicos a Ida y Vuelta · J${structure.startRound}–J38 (${structure.rounds} rondas)`
              : "Liga Regular de 38 Jornadas (Playoffs desactivados)"}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Playoffs, Franquicias y Draft
          </h1>
        </div>

        {playoffs.stage === "inactive" && structure.enabled && activeUser.isAdmin && (
          <button
            type="button"
            onClick={() => setFeedback(jumpToPlayoffs().message)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
          >
            <Flag className="h-3.5 w-3.5" />
            Iniciar Playoffs (Franquicias)
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* ESTADO 1: INACTIVO */}
      {playoffs.stage === "inactive" && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Trophy className="mt-0.5 h-5 w-5 text-[#14532D]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Los Playoffs se activan al terminar la Jornada 35
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Actualmente estás en la <strong>Jornada {state.currentRound}</strong> de liga
                regular. En este Sandbox puedes pulsar{" "}
                <strong>&ldquo;Simular Salto a Playoffs (J35)&rdquo;</strong> para probar de inmediato
                la selección de Jugadores Franquicia, la Sala de Draft (lineal + serpiente) y el
                cuadro eliminatorio de Cuartos, Semifinales y Final.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-3 text-xs">
            <div className="rounded border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-900">1. Jugadores Franquicia</p>
              <p className="mt-1 text-slate-600">
                1º y 2º blindan 2 jugadores gratis; 3º y 4º blindan 1 jugador; 5º al 8º entran con
                plantilla vacía.
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-900">2. Reinicio y Draft</p>
              <p className="mt-1 text-slate-600">
                Rondas 1–2 en orden lineal (1º→8º) y desde Ronda 3 en orden serpiente hasta completar
                plantillas.
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-900">3. Eliminatorias + Candados</p>
              <p className="mt-1 text-slate-600">
                Cuartos (J36), Semis (J37) y Final (J38). 1º recibe 2 candados de inmunidad y 2º
                recibe 1.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ESTADO 2: SELECCIÓN DE JUGADORES FRANQUICIA */}
      {playoffs.stage === "franchise" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 px-5 py-4">
            <div className="text-xs text-amber-950">
              <p className="font-semibold">Paso 1 de 3 — Selección de Jugadores Franquicia</p>
              <p className="mt-0.5 text-amber-900">
                Elige los jugadores que blindas gratis antes de reiniciar plantillas. Puedes cambiar
                de usuario en <em>Modo Dios</em> para elegir los de otros clasificados o pulsar
                Iniciar Draft (autocompleta los no confirmados).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(startDraftPhase().message)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
            >
              <Play className="h-3.5 w-3.5" />
              Cerrar Franquicias e Iniciar Draft
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {playoffs.seeding.slice(0, 4).map((uidVal, idx) => {
              const prof = profileMap.get(uidVal)!;
              const slots = getFranchiseSlotsForSeed(idx);
              const selectedIds = playoffs.franchiseSelections[uidVal] ?? [];
              const confirmed = playoffs.franchiseConfirmed[uidVal];
              const userRoster = state.rosters
                .filter((r) => r.userId === uidVal)
                .sort(
                  (a, b) =>
                    (playerMap.get(b.playerId)?.marketValue ?? 0) -
                    (playerMap.get(a.playerId)?.marketValue ?? 0)
                );

              return (
                <section
                  key={uidVal}
                  className={`rounded-lg border bg-white ${
                    uidVal === activeUser.id ? "border-[#14532D]" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        #{idx + 1} · {prof.teamName} ({prof.username})
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Franquicias: {selectedIds.length}/{slots} seleccionados
                      </p>
                    </div>
                    {confirmed ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirmado
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => confirmFranchiseSelection(uidVal)}
                        className="rounded border border-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-[#14532D] hover:bg-[#14532D] hover:text-white"
                      >
                        Confirmar
                      </button>
                    )}
                  </div>

                  <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                    {userRoster.map((r) => {
                      const pl = playerMap.get(r.playerId);
                      if (!pl) return null;
                      const isSelected = selectedIds.includes(pl.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setFeedback(toggleFranchisePlayer(uidVal, pl.id).message)}
                          className={`flex w-full items-center justify-between px-4 py-2 text-left text-xs transition-colors ${
                            isSelected ? "bg-emerald-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <PositionBadge position={pl.position} compact />
                            <span className="font-semibold text-slate-900">{pl.shortName}</span>
                            <span className="text-[11px] text-slate-500">{pl.teamShort}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                              {formatEuros(pl.marketValue)}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                isSelected
                                  ? "bg-[#14532D] text-white"
                                  : "border border-slate-200 bg-white text-slate-500"
                              }`}
                            >
                              {isSelected ? "Blindado" : "Elegir"}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* ESTADO 3: SALA DE DRAFT */}
      {playoffs.stage === "draft" && currentTurn && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#14532D] bg-[#14532D] px-5 py-4 text-white">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Sala de Draft · Ronda {currentTurn.round} (
                  {currentTurn.round <= 2 ? "Orden Lineal" : "Orden Serpiente"})
                </p>
                {realtimeLive && (
                  <span className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
                    <Radio className="h-3 w-3" />
                    Realtime activo
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-lg font-bold">
                Turno de: {profileMap.get(currentTurn.userId)?.teamName} (
                {profileMap.get(currentTurn.userId)?.username})
                {currentTurn.userId === activeUser.id && (
                  <span className="ml-2 rounded bg-amber-400 px-2 py-0.5 text-xs font-bold text-slate-900">
                    ¡ES TU TURNO!
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {secondsLeft !== null && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold tabular-nums ${
                    secondsLeft <= 10
                      ? "bg-red-600 text-white"
                      : "bg-white/15 text-white"
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  {secondsLeft}s
                </div>
              )}
              {(activeUser.isAdmin || currentTurn.userId === activeUser.id) && (
                <button
                  type="button"
                  onClick={() => setFeedback(autoPickCurrentTurn().message)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Auto-pick turno
                </button>
              )}
              {mode !== "supabase" && (
                <button
                  type="button"
                  onClick={() => setFeedback(autoCompleteDraft().message)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-emerald-50"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  Completar Draft automáticamente
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Pool de jugadores disponibles */}
            <section className="rounded-lg border border-slate-200 bg-white lg:col-span-8">
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar jugador disponible..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full rounded border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#14532D] focus:outline-none"
                  />
                </div>
                <select
                  value={posFilter}
                  onChange={(e) => setPosFilter(e.target.value as Position | "ALL")}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="ALL">Todas</option>
                  <option value="GK">POR</option>
                  <option value="DEF">DEF</option>
                  <option value="MID">MED</option>
                  <option value="FWD">DEL</option>
                </select>
              </div>

              <div className="max-h-[500px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Pos</th>
                      <th className="px-4 py-2">Jugador</th>
                      <th className="px-3 py-2 text-right">Pts</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                      <th className="px-4 py-2 text-right">Pick</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {availableDraftPlayers.slice(0, 45).map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2">
                          <PositionBadge position={p.position} compact />
                        </td>
                        <td className="px-4 py-2">
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="text-[11px] text-slate-500">{p.teamName}</p>
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-slate-700 tabular-nums">
                          {p.totalPoints}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 tabular-nums">
                          {formatEuros(p.marketValue)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setFeedback(makeDraftPick(p.id).message)}
                            className="rounded bg-[#14532D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1B4332]"
                          >
                            Elegir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Progreso de plantillas y últimos picks */}
            <div className="space-y-4 lg:col-span-4">
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Plantillas (Objetivo: {playoffs.draftTargetSquadSize})
                  </h2>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {playoffs.seeding.map((uidVal, idx) => {
                    const prof = profileMap.get(uidVal)!;
                    const count = state.rosters.filter((r) => r.userId === uidVal).length;
                    const isCurrent = currentTurn.userId === uidVal;
                    return (
                      <div
                        key={uidVal}
                        className={`flex items-center justify-between px-4 py-2 ${
                          isCurrent ? "bg-emerald-50 font-semibold" : ""
                        }`}
                      >
                        <span className="truncate text-slate-800">
                          #{idx + 1} {prof.username}
                        </span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {count}/{playoffs.draftTargetSquadSize}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Últimos Picks ({playoffs.draftPicks.length})
                  </h2>
                </div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs">
                  {playoffs.draftPicks.length === 0 ? (
                    <p className="p-4 text-center text-slate-500">Aún no hay selecciones.</p>
                  ) : (
                    [...playoffs.draftPicks]
                      .reverse()
                      .slice(0, 15)
                      .map((pk) => {
                        const pl = playerMap.get(pk.playerId);
                        const prof = profileMap.get(pk.userId);
                        return (
                          <div
                            key={pk.pickNumber}
                            className="flex items-center justify-between px-4 py-2"
                          >
                            <span className="text-slate-600">
                              <strong className="tabular-nums">#{pk.pickNumber}</strong>{" "}
                              {prof?.username}
                            </span>
                            <span className="font-semibold text-slate-900">{pl?.shortName}</span>
                          </div>
                        );
                      })
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ESTADO 4: CUADRO ELIMINATORIO (J36, J37, J38 y CAMPEÓN) */}
      {(playoffs.stage === "quarterfinal" ||
        playoffs.stage === "semifinal" ||
        playoffs.stage === "final" ||
        playoffs.stage === "champion") && (
        <div className="space-y-6">
          {playoffs.stage === "champion" && playoffs.championUserId ? (
            <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 p-5">
              <div className="flex items-center gap-3">
                <Trophy className="h-8 w-8 text-amber-700" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                    Campeón de Clausulazo
                  </p>
                  <h2 className="text-xl font-bold text-slate-900">
                    {profileMap.get(playoffs.championUserId)?.teamName} (
                    {profileMap.get(playoffs.championUserId)?.username})
                  </h2>
                </div>
              </div>
              <Sparkles className="h-6 w-6 text-amber-600" />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4">
              <div className="text-xs">
                <p className="font-semibold text-slate-900">
                  Ronda activa:{" "}
                  {playoffs.stage === "quarterfinal"
                    ? "Cuartos de Final"
                    : playoffs.stage === "semifinal"
                    ? "Semifinales"
                    : "Gran Final"}{" "}
                  — <strong>{playoffs.currentLeg === 1 ? "IDA" : "VUELTA"}</strong> (Jornada{" "}
                  {state.currentRound})
                </p>
                <p className="mt-0.5 text-slate-500">
                  Eliminatorias a doble partido (suma de Ida + Vuelta).{" "}
                  {playoffs.byes.length > 0 && (
                    <span className="font-semibold text-[#14532D]">
                      Exentos (Bye) esta ronda:{" "}
                      {playoffs.byes.map((id) => profileMap.get(id)?.teamName).join(", ")}.
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(simulateEndMatchday().message)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
              >
                <FastForward className="h-3.5 w-3.5" />
                Simular Fin de Ronda (J{state.currentRound})
              </button>
            </div>
          )}

          {/* Cuadro visual 3 columnas */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Cuartos de Final (J36)
              </h3>
              <div className="space-y-3">{qfFixtures.map(renderBracketMatch)}</div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Semifinales (J37)
              </h3>
              {sfFixtures.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-300 bg-white/50 p-6 text-center text-xs text-slate-500">
                  Pendiente de Cuartos (J36)
                </div>
              ) : (
                <div className="space-y-3 md:pt-8">{sfFixtures.map(renderBracketMatch)}</div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Gran Final (J38)
              </h3>
              {finalFixtures.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-300 bg-white/50 p-6 text-center text-xs text-slate-500">
                  Pendiente de Semifinales (J37)
                </div>
              ) : (
                <div className="space-y-3 md:pt-20">{finalFixtures.map(renderBracketMatch)}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-amber-700" />
            <span>
              <strong>Candados de inmunidad:</strong> En caso de empate exacto en una eliminatoria,
              avanza el mánager con mejor posición en Liga Regular.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
