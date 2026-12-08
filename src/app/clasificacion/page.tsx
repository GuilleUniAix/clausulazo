"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck, Trophy } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { formatEuros } from "@/lib/format";
import { formatFantasyScore } from "@/lib/rules";

export default function ClasificacionPage() {
  const { state, activeUser, standings, profileMap } = useLeague();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Liga Regular (Jornadas 1 a 35)
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Clasificación General
          </h1>
          <p className="text-xs text-slate-500">
            Desempate: 1º Puntos Fantasy totales acumulados · 2º Enfrentamiento directo. Pulsa cualquier club para inspeccionar su plantilla.
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3 w-12">#</th>
                <th className="px-4 py-3">Club / Mánager</th>
                <th className="px-3 py-3 text-center">PJ</th>
                <th className="px-3 py-3 text-center">G</th>
                <th className="px-3 py-3 text-center">E</th>
                <th className="px-3 py-3 text-center">P</th>
                <th className="px-3 py-3 text-right">Pts Fantasy</th>
                <th className="px-3 py-3 text-right">Valor Plantilla</th>
                <th className="px-4 py-3 text-right">Pts Liga</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {standings.map((row, idx) => {
                const prof = profileMap.get(row.userId)!;
                const isMe = row.userId === activeUser.id;
                const targetHref = isMe ? "/equipo" : `/club/${prof.id}`;
                return (
                  <tr
                    key={row.userId}
                    className={isMe ? "bg-emerald-50/60" : "hover:bg-slate-50"}
                  >
                    <td className="px-4 py-3 font-bold tabular-nums">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs ${
                          idx < 2
                            ? "bg-[#14532D] text-white"
                            : idx < 4
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={targetHref} className="group flex items-center gap-2.5">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[11px] font-bold text-white"
                          style={{ backgroundColor: prof.accentColor }}
                        >
                          {prof.initials}
                        </span>
                        <div>
                          <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                            {prof.teamName}
                            {isMe && (
                              <span className="ml-1.5 rounded bg-[#14532D]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#14532D]">
                                Tú
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">{prof.username}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-center text-slate-700 tabular-nums">{row.played}</td>
                    <td className="px-3 py-3 text-center font-medium text-emerald-700 tabular-nums">
                      {row.wins}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-600 tabular-nums">{row.draws}</td>
                    <td className="px-3 py-3 text-center text-red-600 tabular-nums">{row.losses}</td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-800 tabular-nums">
                      {formatFantasyScore(row.fantasyPoints, state.settings.allowDecimals)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700 tabular-nums">
                      {formatEuros(row.squadValue)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-slate-900 tabular-nums">
                      {row.leaguePoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Leyenda de ventajas para Playoffs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#14532D]">
            <Trophy className="h-4 w-4" />
            1º y 2º Clasificado
          </div>
          <p className="mt-1.5 text-slate-600 leading-relaxed">
            Conservan <strong>2 Jugadores Franquicia</strong> gratis antes del Draft + eligen
            primeros en Rondas 1 y 2 + reciben <strong>Candados de inmunidad</strong> (1º: 2, 2º: 1).
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            3º y 4º Clasificado
          </div>
          <p className="mt-1.5 text-slate-600 leading-relaxed">
            Conservan <strong>1 Jugador Franquicia</strong> de su plantilla actual antes del
            reinicio y eligen 3º y 4º en las dos primeras rondas lineales.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" />
            5º al 8º Clasificado
          </div>
          <p className="mt-1.5 text-slate-600 leading-relaxed">
            Entran sin jugadores previos al Draft, pero desde la <strong>Ronda 3</strong> se activa
            el orden serpiente (el 8º elige dos veces seguidas).
          </p>
        </div>
      </div>
    </div>
  );
}
