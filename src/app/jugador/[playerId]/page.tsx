"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Eye,
  EyeOff,
  History,
  Lock,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { isClauseLocked } from "@/lib/rules";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { PointsPill } from "@/components/ui/points-badge";
import { PriceChart } from "@/components/ui/price-chart";
import { ClausulazoModal } from "@/components/modals/clausulazo-modal";
import {
  FootballBootIcon,
  MatchCardIcon,
  MatchStatIcons,
  SoccerBallIcon,
} from "@/components/ui/match-stat-icons";

export default function PlayerDetailPage() {
  const params = useParams<{ playerId: string }>();
  const router = useRouter();
  const { state, activeUser, playerMap, profileMap, toggleWatchlist } = useLeague();
  const [showClauseModal, setShowClauseModal] = useState(false);

  const player = playerMap.get(params.playerId);
  if (!player) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
        Jugador no encontrado.{" "}
        <button onClick={() => router.back()} className="font-semibold text-[#14532D] underline">
          Volver
        </button>
      </div>
    );
  }

  const rosterEntry = state.rosters.find((r) => r.playerId === player.id);
  const owner = rosterEntry ? profileMap.get(rosterEntry.userId) : null;
  const isMine = owner?.id === activeUser.id;
  const isRival = Boolean(owner && !isMine);
  const locked = rosterEntry ? isClauseLocked(rosterEntry, state.simulatedDate) : false;

  const isInMarketToday = state.marketListings.some((l) => l.playerId === player.id);
  const isWatched = (state.watchlists[activeUser.id] ?? []).includes(player.id);

  const stats = player.seasonStats;
  const avgPoints =
    stats.matchesPlayed > 0 ? (player.totalPoints / stats.matchesPlayed).toFixed(1) : "0.0";
  const avgRating =
    stats.matchesPlayed > 0 ? (stats.ratingSum / stats.matchesPlayed).toFixed(2) : "—";
  const valueDiff = player.marketValue - player.previousMarketValue;

  const methodLabel = (method: string) => {
    switch (method) {
      case "initial":
        return "Reparto inicial";
      case "market":
        return "Mercado libre";
      case "clausulazo":
        return "Clausulazo";
      case "offer":
        return "Traspaso acordado";
      case "draft":
        return "Draft Playoffs";
      default:
        return method;
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabecera de Ficha */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              aria-label="Volver"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <PlayerAvatar
              photoUrl={player.photoUrl}
              name={player.name}
              teamShort={player.teamShort}
              teamLogoUrl={player.teamLogoUrl}
              teamName={player.teamName}
              size="lg"
              showCrest
            />

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <PositionBadge position={player.position} />
                <h1 className="text-xl font-bold tracking-tight text-slate-900">{player.name}</h1>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    player.status === "available"
                      ? "bg-emerald-50 text-emerald-800"
                      : player.status === "doubt"
                      ? "bg-amber-50 text-amber-800"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {player.status === "available"
                    ? "Disponible"
                    : player.status === "doubt"
                    ? "Duda"
                    : "Lesionado"}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-800">{player.teamName}</span>
                <span>·</span>
                {owner ? (
                  <span>
                    En plantilla de{" "}
                    <Link
                      href={isMine ? "/equipo" : `/club/${owner.id}`}
                      className="font-semibold text-[#14532D] hover:underline"
                    >
                      {owner.teamName} ({owner.username})
                    </Link>
                  </span>
                ) : isInMarketToday ? (
                  <Link href="/mercado" className="font-semibold text-[#14532D] hover:underline">
                    En el Mercado Libre hoy
                  </Link>
                ) : (
                  <span className="text-slate-500">Agente libre</span>
                )}
              </div>
            </div>
          </div>

          {/* Botones de Watchlist y Clausulazo */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleWatchlist(player.id)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
                isWatched
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {isWatched ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-amber-700" />
                  En Watchlist
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                  Añadir a Watchlist
                </>
              )}
            </button>

            {isRival && rosterEntry && owner && (
              <button
                type="button"
                disabled={locked}
                onClick={() => setShowClauseModal(true)}
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold ${
                  locked
                    ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                    : "bg-[#DC2626] text-white hover:bg-red-700"
                }`}
              >
                {locked ? <Lock className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                {locked
                  ? rosterEntry.isPlayoffProtected
                    ? "Protegido (Candado)"
                    : `Bloqueado hasta ${formatShortDate(rosterEntry.clauseLockedUntil!)}`
                  : "Intentar Clausulazo"}
              </button>
            )}
          </div>
        </div>

        {/* Barra de valor + puntos */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <div>
            <p className="text-[11px] text-slate-500">Valor de Mercado</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-slate-900 tabular-nums">
                {formatEuros(player.marketValue)}
              </span>
              {valueDiff !== 0 && (
                <span
                  className={`inline-flex items-center text-[11px] font-semibold tabular-nums ${
                    valueDiff > 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  {valueDiff > 0 ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  )}
                  {formatEuros(Math.abs(valueDiff))}
                </span>
              )}
            </div>
          </div>

          <div>
            <p className="text-[11px] text-slate-500">Última Jornada</p>
            <div className="mt-1">
              <PointsPill points={player.lastPoints} size="lg" />
            </div>
          </div>

          <div>
            <p className="text-[11px] text-slate-500">Puntos Totales / Media</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {player.totalPoints}{" "}
              <span className="text-xs font-medium text-slate-500">({avgPoints} / part.)</span>
            </p>
          </div>

          <div>
            <p className="text-[11px] text-slate-500">
              {isMine ? "Cláusula" : "Estado de Cláusula"}
            </p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {isMine && rosterEntry ? (
                <span className="text-[#14532D]">{formatEuros(rosterEntry.secretClause)}</span>
              ) : isRival ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                  <Lock className="h-3.5 w-3.5" />
                  Privada (solo dueño)
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500">Sin propietario</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Estadísticas detalladas + Gráfico de precio */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Estadísticas de Temporada (La Liga)
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Nota media Sofascore</p>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">{avgRating}</p>
            </div>
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Mejor jornada</p>
              <p className="mt-1 text-base font-bold text-[#14532D] tabular-nums">
                {stats.bestRoundPoints} pts
              </p>
            </div>
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <SoccerBallIcon className="h-3.5 w-3.5" />
                Goles en Liga
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">{stats.goals}</p>
            </div>
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <FootballBootIcon className="h-3.5 w-3.5" />
                Asistencias
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {stats.assists}
              </p>
            </div>
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Partidos / Minutos</p>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {stats.matchesPlayed}{" "}
                <span className="text-xs font-normal text-slate-500">
                  ({stats.minutesPlayed}&apos;)
                </span>
              </p>
            </div>
            <div className="rounded border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <MatchCardIcon color="yellow" className="h-3 w-2.5" />
                <MatchCardIcon color="red" className="h-3 w-2.5" />
                Tarjetas (A / R)
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {stats.yellowCards} / {stats.redCards}
              </p>
            </div>
          </div>

          {/* Desglose por jornada con iconos */}
          {(() => {
            const roundBreakdown = state.matchdays
              .filter((m) => m.statsByPlayer[player.id])
              .sort((a, b) => b.roundNumber - a.roundNumber);
            if (roundBreakdown.length === 0) return null;
            return (
              <div className="mt-4 border-t border-slate-100 pt-3 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Desglose por jornada
                </p>
                <div className="divide-y divide-slate-100 rounded border border-slate-200 bg-white">
                  {roundBreakdown.map((md) => {
                    const st = md.statsByPlayer[player.id];
                    return (
                      <div
                        key={md.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-700 tabular-nums">
                            J{md.roundNumber}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {st.minutesPlayed > 0
                              ? `${st.minutesPlayed}' · Nota ${st.rating.toFixed(1)}`
                              : "Sin jugar"}
                          </span>
                          <MatchStatIcons stat={st} />
                        </div>
                        <PointsPill points={st.points} size="sm" />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#14532D]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Historial de Valor de Mercado
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">Variación semanal acotada a ±15%</span>
          </div>
          <PriceChart history={player.priceHistory} />
        </section>
      </div>

      {/* Historial de Propietarios y Traspasos */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Historial de Propietarios y Fichajes en la Liga
            </h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {player.ownershipHistory.length} registro(s)
          </span>
        </div>

        {player.ownershipHistory.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            Este jugador todavía no ha pertenecido a ningún club de la liga.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">Club / Mánager</th>
                  <th className="px-4 py-2.5">Operación</th>
                  <th className="px-4 py-2.5 text-center">Periodo</th>
                  <th className="px-4 py-2.5 text-center">Duración</th>
                  <th className="px-5 py-2.5 text-right">Precio de Compra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...player.ownershipHistory].reverse().map((rec) => {
                  const prof = profileMap.get(rec.userId);
                  if (!prof) return null;
                  const endRound = rec.releasedAtRound ?? state.currentRound;
                  const duration = Math.max(1, endRound - rec.acquiredAtRound + 1);
                  const isCurrent = rec.releasedAtRound === null;

                  return (
                    <tr key={rec.id} className={isCurrent ? "bg-emerald-50/40" : ""}>
                      <td className="px-5 py-3">
                        <Link
                          href={prof.id === activeUser.id ? "/equipo" : `/club/${prof.id}`}
                          className="font-semibold text-slate-900 hover:text-[#14532D] hover:underline"
                        >
                          {prof.teamName}
                        </Link>
                        <p className="text-[11px] text-slate-500">{prof.username}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            rec.method === "clausulazo"
                              ? "bg-red-50 text-red-700"
                              : rec.method === "offer"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {methodLabel(rec.method)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-slate-700 tabular-nums">
                        J{rec.acquiredAtRound} —{" "}
                        {isCurrent ? (
                          <strong className="text-[#14532D]">Actual</strong>
                        ) : (
                          `J${rec.releasedAtRound}`
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-600 tabular-nums">
                        {duration} {duration === 1 ? "jornada" : "jornadas"}
                      </td>
                      <td className="px-5 py-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatEuros(rec.price)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showClauseModal && isRival && rosterEntry && owner && (
        <ClausulazoModal
          player={player}
          rosterEntry={rosterEntry}
          owner={owner}
          onClose={() => setShowClauseModal(false)}
        />
      )}
    </div>
  );
}
