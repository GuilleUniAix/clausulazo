"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, Clock, MapPin, RefreshCw, Trophy } from "lucide-react";
import type { LaLigaLiveResponse } from "@/app/api/laliga/route";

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

function getZoneBarColor(rank: number, desc: string | null): string {
  const d = (desc ?? "").toLowerCase();
  if (d.includes("champions") || rank <= 4) return "bg-[#14532D]";
  if (d.includes("europa league") || rank === 5) return "bg-blue-600";
  if (d.includes("conference") || rank === 6) return "bg-amber-500";
  if (d.includes("relegation") || rank >= 18) return "bg-[#DC2626]";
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
  const [loading, setLoading] = useState(true);

  const fetchLaLiga = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/laliga");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLaLiga();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Competición Real · Temporada 2026/27
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            La Liga — {data ? data.nextRoundLabel : "Cargando..."}
          </h1>
          <p className="text-xs text-slate-500">
            Partidos reales de la próxima jornada y clasificación oficial actualizada.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchLaLiga()}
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
          {/* Próxima jornada: partidos reales */}
          <section className="rounded-lg border border-slate-200 bg-white xl:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#14532D]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Partidos · {data?.nextRoundLabel ?? "Próxima Jornada"}
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                {data?.fixtures.length ?? 0} partidos
              </span>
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
                    <div key={fx.id} className="px-4 py-3 hover:bg-slate-50/70">
                      <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1 capitalize">
                          <Clock className="h-3 w-3" />
                          {formatKickoffDate(fx.date)} · {formatKickoffTime(fx.date)}
                        </span>
                        {isLive ? (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-700 tabular-nums">
                            EN VIVO {fx.elapsed ? `${fx.elapsed}'` : ""}
                          </span>
                        ) : isFinished ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600">
                            Final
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
                  <span className="h-2 w-2 rounded-full bg-[#14532D]" /> Champions
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-600" /> Europa
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Descenso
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
                              row.rank,
                              row.description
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
    </div>
  );
}
