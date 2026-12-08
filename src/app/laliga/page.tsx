"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  RefreshCw,
  Trophy,
  X,
} from "lucide-react";
import type { LaLigaLiveResponse, RealFixtureItem } from "@/app/api/laliga/route";
import type { MatchSummaryResponse, MatchTeamBreakdown } from "@/app/api/laliga/match/[eventId]/route";
import { PositionBadge } from "@/components/ui/position-badge";
import { PointsPill } from "@/components/ui/points-badge";
import { MatchStatIcons } from "@/components/ui/match-stat-icons";

function formatKickoffDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatKickoffTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getZoneBarColor(rank: number): string {
  if (rank <= 4) return "bg-[#14532D]"; // Champions League (1º–4º)
  if (rank === 5) return "bg-blue-600"; // Europa League (5º)
  if (rank === 6) return "bg-amber-500"; // Conference League (6º)
  if (rank >= 18) return "bg-[#DC2626]"; // Descenso (18º–20º)
  return "bg-transparent";
}

function FormPills({ form }: { form: string }) {
  const chars = form.slice(-5).split("");
  if (chars.length === 0) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex items-center gap-0.5">
      {chars.map((c, idx) => {
        const cls =
          c === "W"
            ? "bg-[#14532D] text-white"
            : c === "D"
            ? "bg-slate-300 text-slate-800"
            : "bg-[#DC2626] text-white";
        const label = c === "W" ? "G" : c === "D" ? "E" : "P";
        return (
          <span
            key={idx}
            className={`inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-[9px] font-bold ${cls}`}
          >
            {label}
          </span>
        );
      })}
    </span>
  );
}

export default function LaLigaPage() {
  const [data, setData] = useState<LaLigaLiveResponse | null>(null);
  const [selectedRound, setSelectedRound] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeMatch, setActiveMatch] = useState<RealFixtureItem | null>(null);
  const [matchSummary, setMatchSummary] = useState<MatchSummaryResponse | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);

  const openMatchBreakdown = async (fx: RealFixtureItem) => {
    setActiveMatch(fx);
    setMatchSummary(null);
    setLoadingMatch(true);
    try {
      const res = await fetch(`/api/laliga/match/${fx.id}`);
      if (res.ok) {
        setMatchSummary(await res.json());
      }
    } finally {
      setLoadingMatch(false);
    }
  };

  const fetchLaLiga = useCallback(async (round?: number | null) => {
    setLoading(true);
    try {
      const url = round ? `/api/laliga?round=${round}` : "/api/laliga";
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as LaLigaLiveResponse;
        setData(json);
        setSelectedRound(json.selectedRound);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLaLiga(null);
  }, [fetchLaLiga]);

  const currentRoundVal = selectedRound ?? data?.selectedRound ?? 16;

  const goToRound = (r: number) => {
    const clamped = Math.max(1, Math.min(38, r));
    setSelectedRound(clamped);
    void fetchLaLiga(clamped);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Competición Real · Temporada 2026/27
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            La Liga — {data ? data.selectedRoundLabel : "Cargando..."}
          </h1>
          <p className="text-xs text-slate-500">
            Navega entre jornadas anteriores y próximas para consultar resultados reales, rivales y
            clasificación oficial.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchLaLiga(currentRoundVal)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {loading && !data ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Cargando partidos y clasificación real de La Liga 2026/27...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Partidos de la jornada seleccionada con navegación < J1..J38 > */}
          <section className="rounded-lg border border-slate-200 bg-white xl:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#14532D]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Partidos · J{currentRoundVal}
                </h2>
                {data && currentRoundVal === data.nextRound && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                    Próxima
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={loading || currentRoundVal <= 1}
                  onClick={() => goToRound(currentRoundVal - 1)}
                  aria-label="Jornada anterior"
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  value={currentRoundVal}
                  disabled={loading}
                  onChange={(e) => goToRound(Number(e.target.value))}
                  aria-label="Seleccionar jornada"
                  className="h-7 rounded border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 tabular-nums focus:border-[#14532D] focus:outline-none"
                >
                  {Array.from({ length: 38 }, (_, i) => i + 1).map((r) => (
                    <option key={r} value={r}>
                      Jornada {r}
                      {data && r === data.nextRound ? " (Próx.)" : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={loading || currentRoundVal >= 38}
                  onClick={() => goToRound(currentRoundVal + 1)}
                  aria-label="Jornada siguiente"
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {!data || data.fixtures.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No hay partidos programados disponibles en este momento.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.fixtures.map((fx) => {
                  const isLive = ["1H", "HT", "2H", "ET", "P", "LIVE"].includes(fx.statusShort);
                  const isFinished = ["FT", "AET", "PEN"].includes(fx.statusShort);
                  const showScore = isLive || isFinished;

                  return (
                    <div
                      key={fx.id}
                      onClick={() => {
                        if (showScore) void openMatchBreakdown(fx);
                      }}
                      className={`px-4 py-3 transition-colors ${
                        showScore
                          ? "cursor-pointer hover:bg-emerald-50/50"
                          : "hover:bg-slate-50/70"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1 capitalize">
                          <Clock className="h-3 w-3" />
                          {formatKickoffDate(fx.date)} · {formatKickoffTime(fx.date)}
                        </span>
                        {isLive ? (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-700 tabular-nums">
                            EN VIVO {fx.elapsed ? `${fx.elapsed}'` : ""} · Ver puntos
                          </span>
                        ) : isFinished ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-[#14532D]">
                            Final · Ver puntos →
                          </span>
                        ) : fx.venue ? (
                          <span className="inline-flex max-w-[160px] items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {fx.venue}
                          </span>
                        ) : null}
                      </div>

                      <div className="grid grid-cols-11 items-center gap-2 text-xs">
                        <div className="col-span-4 flex items-center justify-end gap-2 min-w-0">
                          <span className="truncate text-right font-semibold text-slate-900">
                            {fx.home.name}
                          </span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={fx.home.logo}
                            alt={fx.home.name}
                            className="h-5 w-5 shrink-0 object-contain"
                          />
                        </div>

                        <div className="col-span-3 flex items-center justify-center">
                          {showScore ? (
                            <span
                              className={`rounded px-2 py-0.5 text-xs font-bold tabular-nums ${
                                isLive
                                  ? "bg-red-600 text-white"
                                  : "border border-slate-200 bg-slate-50 text-slate-900"
                              }`}
                            >
                              {fx.home.goals ?? 0} - {fx.away.goals ?? 0}
                            </span>
                          ) : (
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                              {formatKickoffTime(fx.date)}
                            </span>
                          )}
                        </div>

                        <div className="col-span-4 flex items-center gap-2 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={fx.away.logo}
                            alt={fx.away.name}
                            className="h-5 w-5 shrink-0 object-contain"
                          />
                          <span className="truncate font-semibold text-slate-900">
                            {fx.away.name}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Clasificación real de La Liga */}
          <section className="rounded-lg border border-slate-200 bg-white xl:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#14532D]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Clasificación Real · La Liga 2026/27
                </h2>
              </div>
              <div className="hidden sm:flex items-center gap-3 text-[10px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#14532D]" /> Champions (1-4)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-600" /> Europa (5)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Conference (6)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Descenso (18-20)
                </span>
              </div>
            </div>

            {!data || data.standings.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Clasificación no disponible en este momento.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="w-10 px-3 py-2.5 text-center">#</th>
                      <th className="px-2 py-2.5">Club</th>
                      <th className="px-2 py-2.5 text-center">PJ</th>
                      <th className="hidden sm:table-cell px-2 py-2.5 text-center">G</th>
                      <th className="hidden sm:table-cell px-2 py-2.5 text-center">E</th>
                      <th className="hidden sm:table-cell px-2 py-2.5 text-center">P</th>
                      <th className="px-2 py-2.5 text-center">DG</th>
                      <th className="hidden md:table-cell px-2 py-2.5 text-center">Forma</th>
                      <th className="px-4 py-2.5 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.standings.map((row) => (
                      <tr key={row.teamId} className="hover:bg-slate-50">
                        <td className="relative px-3 py-2 text-center font-bold text-slate-700 tabular-nums">
                          <span
                            className={`absolute inset-y-0.5 left-0 w-1 rounded-r ${getZoneBarColor(
                              row.rank
                            )}`}
                          />
                          {row.rank}
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={row.teamLogo}
                              alt={row.teamName}
                              className="h-5 w-5 shrink-0 object-contain"
                            />
                            <span className="truncate font-semibold text-slate-900">
                              {row.teamName}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-center text-slate-600 tabular-nums">
                          {row.played}
                        </td>
                        <td className="hidden sm:table-cell px-2 py-2 text-center text-slate-600 tabular-nums">
                          {row.win}
                        </td>
                        <td className="hidden sm:table-cell px-2 py-2 text-center text-slate-600 tabular-nums">
                          {row.draw}
                        </td>
                        <td className="hidden sm:table-cell px-2 py-2 text-center text-slate-600 tabular-nums">
                          {row.lose}
                        </td>
                        <td
                          className={`px-2 py-2 text-center font-medium tabular-nums ${
                            row.goalsDiff > 0
                              ? "text-emerald-700"
                              : row.goalsDiff < 0
                              ? "text-red-600"
                              : "text-slate-500"
                          }`}
                        >
                          {row.goalsDiff > 0 ? `+${row.goalsDiff}` : row.goalsDiff}
                        </td>
                        <td className="hidden md:table-cell px-2 py-2 text-center">
                          <FormPills form={row.form} />
                        </td>
                        <td className="px-4 py-2 text-right font-bold text-slate-900 tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal de desglose de puntos de jugadores del partido */}
      {activeMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4"
          onClick={() => setActiveMatch(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera del partido */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeMatch.home.logo}
                    alt={activeMatch.home.name}
                    className="h-6 w-6 object-contain"
                  />
                  <span className="text-sm font-bold text-slate-900">{activeMatch.home.name}</span>
                </div>
                <span className="rounded bg-[#14532D] px-2.5 py-0.5 text-sm font-bold text-white tabular-nums">
                  {activeMatch.home.goals ?? 0} - {activeMatch.away.goals ?? 0}
                </span>
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeMatch.away.logo}
                    alt={activeMatch.away.name}
                    className="h-6 w-6 object-contain"
                  />
                  <span className="text-sm font-bold text-slate-900">{activeMatch.away.name}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveMatch(null)}
                aria-label="Cerrar"
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Cuerpo scrollable con ambos equipos */}
            <div className="overflow-y-auto p-4 sm:p-5">
              {loadingMatch ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Cargando desglose de puntos de los jugadores...
                </p>
              ) : !matchSummary?.ok || (!matchSummary.home && !matchSummary.away) ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  No hay estadísticas de jugadores disponibles para este partido todavía.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {([matchSummary.home, matchSummary.away].filter(Boolean) as MatchTeamBreakdown[]).map(
                    (team) => (
                      <div
                        key={team.teamName}
                        className="rounded-md border border-slate-200 bg-white overflow-hidden"
                      >
                        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={team.teamLogo}
                              alt={team.teamName}
                              className="h-5 w-5 object-contain"
                            />
                            <span className="text-xs font-bold text-slate-900">
                              {team.teamName}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                            {team.players.length} jug.
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {team.players.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <PositionBadge position={p.position} compact />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-semibold text-slate-900">
                                      {p.shortName}
                                    </span>
                                    {!p.starter && (
                                      <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-slate-500">
                                        Sup
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
                                    <span>Nota {p.rating.toFixed(1)}</span>
                                    <MatchStatIcons stat={p} />
                                  </div>
                                </div>
                              </div>
                              <PointsPill points={p.points} size="sm" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
