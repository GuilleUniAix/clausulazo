"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  ShieldAlert,
  ShoppingBag,
  Swords,
  Trophy,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { formatEuros, formatShortDate } from "@/lib/format";
import { formatFantasyScore } from "@/lib/rules";
import { PositionBadge } from "@/components/ui/position-badge";

export default function HomePage() {
  const { state, activeUser, standings, playerMap, coachMap, profileMap, respondToOffer } = useLeague();
  const s = state.settings;

  const myStandingIdx = standings.findIndex((s) => s.userId === activeUser.id);
  const myStanding = standings[myStandingIdx];

  const currentFixtures = state.fixtures.filter((f) => f.roundNumber === state.currentRound);
  const myFixture = currentFixtures.find(
    (f) => f.homeUserId === activeUser.id || f.awayUserId === activeUser.id
  );
  const rivalId = myFixture
    ? myFixture.homeUserId === activeUser.id
      ? myFixture.awayUserId
      : myFixture.homeUserId
    : null;
  const rivalProfile = rivalId ? profileMap.get(rivalId) : null;

  const myRoster = state.rosters.filter((r) => r.userId === activeUser.id);
  const linedUpCount = myRoster.filter((r) => r.isLinedUp).length;

  const pendingIncoming = state.clauseOffers.filter(
    (o) => o.toUserId === activeUser.id && o.status === "pending"
  );

  const myBidsCount = state.marketBids.filter((b) => b.userId === activeUser.id).length;

  return (
    <div className="space-y-6">
      {/* Cabecera de página */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Resumen del Club · Jornada {state.currentRound}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {activeUser.teamName}
          </h1>
          <p className="text-xs text-slate-500">
            Mánager activo: <span className="font-medium text-slate-700">{activeUser.username}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/equipo"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
            Gestionar 11 ({linedUpCount}/11)
          </Link>
          <Link
            href="/mercado"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
          >
            <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.75} />
            Ir al Mercado
          </Link>
        </div>
      </div>

      {/* Alerta de saldo negativo */}
      {activeUser.budget < 0 && (
        <div className="flex items-center justify-between gap-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" strokeWidth={2} />
            <div>
              <span className="font-semibold">Saldo negativo ({formatEuros(activeUser.budget)}): </span>
              Si empieza la Jornada {state.currentRound} con presupuesto bajo cero, tu alineación
              puntuará <strong>0 puntos</strong>. Vende algún jugador en Mi Equipo antes del inicio.
            </div>
          </div>
          <Link
            href="/equipo"
            className="shrink-0 rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            Vender jugador
          </Link>
        </div>
      )}

      {/* KPIs compactos */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Posición en Liga</span>
            <Trophy className="h-4 w-4 text-[#14532D]" strokeWidth={1.75} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {myStandingIdx >= 0 ? `${myStandingIdx + 1}º` : "-"}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {myStanding?.leaguePoints ?? 0} pts liga ·{" "}
              {formatFantasyScore(myStanding?.fantasyPoints ?? 0, s.allowDecimals)} pts fantasy
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Presupuesto</span>
            <Wallet className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                activeUser.budget < 0 ? "text-[#DC2626]" : "text-slate-900"
              }`}
            >
              {formatEuros(activeUser.budget)}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Valor plantilla: {formatEuros(myStanding?.squadValue ?? 0)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Próximo Duelo 1v1</span>
            <Swords className="h-4 w-4 text-[#14532D]" strokeWidth={1.75} />
          </div>
          <div className="mt-2">
            {rivalProfile ? (
              <Link
                href={`/club/${rivalProfile.id}`}
                className="block truncate text-base font-bold text-slate-900 hover:text-[#14532D] hover:underline"
              >
                vs {rivalProfile.teamName}
              </Link>
            ) : (
              <p className="truncate text-base font-bold text-slate-900">Sin duelo asignado</p>
            )}
            <p className="text-[11px] text-slate-500">
              {rivalProfile ? `Mánager: ${rivalProfile.username}` : "Fase de Playoffs / Draft"}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Mercado y Ofertas</span>
            <ShieldAlert className="h-4 w-4 text-[#D97706]" strokeWidth={1.75} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {pendingIncoming.length}
            </span>
            <span className="text-xs text-slate-500">ofertas pendientes</span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {myBidsCount} puja(s) oculta(s) en mercado hoy
          </p>
        </div>
      </div>

      {/* Grid principal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Columna izquierda (2/3) */}
        <div className="space-y-6 lg:col-span-2">
          {/* Clasificación rápida */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Clasificación General</h2>
              <Link
                href="/clasificacion"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#14532D] hover:underline"
              >
                Ver tabla completa
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-2.5 w-10">#</th>
                    <th className="px-4 py-2.5">Club / Mánager</th>
                    <th className="px-3 py-2.5 text-center">PJ</th>
                    <th className="px-3 py-2.5 text-center">G-E-P</th>
                    <th className="px-3 py-2.5 text-right">Pts Fantasy</th>
                    <th className="px-4 py-2.5 text-right">Pts Liga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {standings.map((row, idx) => {
                    const prof = profileMap.get(row.userId)!;
                    const isMe = row.userId === activeUser.id;
                    return (
                      <tr
                        key={row.userId}
                        className={isMe ? "bg-emerald-50/60" : "hover:bg-slate-50"}
                      >
                        <td className="px-4 py-2.5 font-semibold text-slate-700 tabular-nums">
                          <span
                            className={`inline-flex h-5 w-5 items-center justify-center rounded text-[11px] ${
                              idx < 2
                                ? "bg-[#14532D] text-white"
                                : idx < 4
                                ? "bg-emerald-100 text-emerald-900"
                                : "text-slate-600"
                            }`}
                          >
                            {idx + 1}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <Link
                            href={isMe ? "/equipo" : `/club/${prof.id}`}
                            className="font-semibold text-slate-900 hover:text-[#14532D] hover:underline"
                          >
                            {prof.teamName}
                            {isMe && (
                              <span className="ml-1.5 rounded bg-[#14532D]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#14532D]">
                                Tú
                              </span>
                            )}
                          </Link>
                          <p className="text-[11px] text-slate-500">{prof.username}</p>
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-600 tabular-nums">
                          {row.played}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-600 tabular-nums">
                          {row.wins}-{row.draws}-{row.losses}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-slate-700 tabular-nums">
                          {formatFantasyScore(row.fantasyPoints, s.allowDecimals)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                          {row.leaguePoints}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Última actividad */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
                <h2 className="text-sm font-semibold text-slate-900">Últimos Movimientos</h2>
              </div>
              <Link
                href="/actividad"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#14532D] hover:underline"
              >
                Ver historial
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {state.activities.slice(0, 6).map((act) => (
                <div key={act.id} className="flex items-start justify-between gap-4 px-5 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          act.type === "clausulazo"
                            ? "bg-[#DC2626]"
                            : act.type === "offer"
                            ? "bg-[#D97706]"
                            : act.type === "playoffs"
                            ? "bg-[#14532D]"
                            : "bg-slate-400"
                        }`}
                      />
                      <p className="text-xs font-semibold text-slate-900">{act.title}</p>
                    </div>
                    <p className="mt-0.5 pl-4 text-xs text-slate-600">{act.description}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                    {formatShortDate(act.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Columna derecha (1/3) */}
        <div className="space-y-6">
          {/* Ofertas formales pendientes */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Ofertas Recibidas (24h)</h2>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                {pendingIncoming.length}
              </span>
            </div>
            <div className="p-4">
              {pendingIncoming.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No tienes ofertas formales pendientes en este momento.
                </p>
              ) : (
                <div className="space-y-3">
                  {pendingIncoming.map((offer) => {
                    const isCoach = offer.targetType === "coach";
                    const pl = isCoach ? null : playerMap.get(offer.playerId);
                    const coach = isCoach ? coachMap.get(offer.playerId) : null;
                    const from = profileMap.get(offer.fromUserId);
                    if ((!pl && !coach) || !from) return null;
                    return (
                      <div
                        key={offer.id}
                        className="rounded-md border border-amber-200 bg-amber-50/50 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {isCoach ? (
                              <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                ENT
                              </span>
                            ) : (
                              <PositionBadge position={pl!.position} compact />
                            )}
                            <span className="text-xs font-semibold text-slate-900">
                              {isCoach ? coach!.name : pl!.shortName}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-slate-900 tabular-nums">
                            {formatEuros(offer.offerAmount)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          De <span className="font-medium text-slate-800">{from.username}</span>{" "}
                          (tras tanteo fallido). Válida hasta {formatShortDate(offer.expiresAt)}.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => respondToOffer(offer.id, true)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#14532D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Aceptar
                          </button>
                          <button
                            type="button"
                            onClick={() => respondToOffer(offer.id, false)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            Rechazar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Mi Watchlist */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">Mi Watchlist</h2>
              <Link href="/mercado" className="text-xs font-medium text-[#14532D] hover:underline">
                Gestionar
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {(state.watchlists[activeUser.id] ?? []).length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  Sin jugadores en seguimiento.
                </p>
              ) : (
                (state.watchlists[activeUser.id] ?? []).slice(0, 5).map((pid) => {
                  const pl = playerMap.get(pid);
                  if (!pl) return null;
                  const inMarket = state.marketListings.some((l) => l.playerId === pid);
                  const entry = state.rosters.find((r) => r.playerId === pid);
                  const owner = entry ? profileMap.get(entry.userId) : null;
                  return (
                    <Link
                      key={pid}
                      href={`/jugador/${pid}`}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <PositionBadge position={pl.position} compact />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{pl.shortName}</p>
                          <p className="text-[10px] text-slate-500">
                            {inMarket
                              ? "En el mercado hoy"
                              : owner
                              ? owner.teamName
                              : "Agente libre"}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-bold text-slate-900 tabular-nums">
                        {formatEuros(pl.marketValue)}
                      </span>
                    </Link>
                  );
                })
              )}
            </div>
          </section>

          {/* Reglas clave de la liga (dinámicas según configuración) */}
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Reglas de {state.name}</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Comisión / Compensación</span>
                <span className="font-semibold text-red-600 tabular-nums">
                  {(s.clauseCommissionRate * 100).toFixed(1).replace(/\.0$/, "")}% /{" "}
                  {(s.sellerCompensationRate * 100).toFixed(1).replace(/\.0$/, "")}%
                </span>
              </li>
              <li className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Subir cláusula</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {s.clauseRaiseCostRatio.toFixed(2).replace(".", ",")} € por 1 € ({s.clauseLockDays}d bloq.)
                </span>
              </li>
              <li className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Prima por punto</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatEuros(s.prizePerPoint)}
                </span>
              </li>
              <li className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Bonus victoria 1v1</span>
                <span className="font-semibold text-[#14532D] tabular-nums">
                  +{formatEuros(s.prizeH2HWin)}
                </span>
              </li>
              <li className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                <span>Máx. mismo club en 11</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {s.maxSameClubInLineup} jugadores
                </span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Formato</span>
                <span className="font-semibold text-slate-900">
                  {s.playoffsEnabled ? "Playoffs Ida/Vuelta + Draft" : "Liga 38 Jornadas"}
                </span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
