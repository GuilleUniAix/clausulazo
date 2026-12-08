"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  Shield,
  ShieldCheck,
  TrendingUp,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { FormationKey, Position } from "@/lib/types";
import { calculateClauseRaiseCost, FORMATIONS, isClauseLocked } from "@/lib/rules";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { TeamCrest } from "@/components/ui/team-crest";
import { PointsPill } from "@/components/ui/points-badge";
import { TacticalPitch } from "@/components/squad/tactical-pitch";

const FORMATION_KEYS = Object.keys(FORMATIONS) as FormationKey[];

export default function EquipoPage() {
  const {
    state,
    activeUser,
    playerMap,
    coachMap,
    setFormation,
    toggleLineupPlayer,
    setCaptain,
    setActiveBench,
    raiseClause,
    toggleListPlayerForSale,
    togglePlayoffLock,
    releaseCoach,
    raiseCoachClause,
  } = useLeague();

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [raisingTarget, setRaisingTarget] = useState<{
    type: "player" | "coach";
    id: string;
  } | null>(null);
  const [raiseMillions, setRaiseMillions] = useState<string>("2");

  const currentFormation: FormationKey = state.formations[activeUser.id] ?? "4-3-3";
  const myCaptainId = state.settings.captainsEnabled ? state.captains[activeUser.id] ?? null : null;
  const myActiveBenchId = state.settings.activeBenchEnabled
    ? state.activeBench[activeUser.id] ?? null
    : null;
  const myCoachEntry = state.settings.coachesEnabled
    ? state.coachRosters.find((c) => c.userId === activeUser.id)
    : undefined;
  const myCoach = myCoachEntry ? coachMap.get(myCoachEntry.coachId) : undefined;
  const myRoster = useMemo(
    () => state.rosters.filter((r) => r.userId === activeUser.id),
    [state.rosters, activeUser.id]
  );

  const starters = useMemo(() => myRoster.filter((r) => r.isLinedUp), [myRoster]);
  const bench = useMemo(() => myRoster.filter((r) => !r.isLinedUp), [myRoster]);

  const totalSquadValue = myRoster.reduce(
    (sum, r) => sum + (playerMap.get(r.playerId)?.marketValue ?? 0),
    0
  );

  const notify = (res: { ok: boolean; message: string }) => {
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleConfirmRaise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!raisingTarget) return;
    const inc = Math.max(0, Math.round(parseFloat(raiseMillions.replace(",", ".")) * 1_000_000) || 0);
    const res =
      raisingTarget.type === "coach"
        ? raiseCoachClause(raisingTarget.id, inc)
        : raiseClause(raisingTarget.id, inc);
    notify(res);
    if (res.ok) setRaisingTarget(null);
  };

  const posOrder: Record<Position, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  const sortedRoster = [...myRoster].sort((a, b) => {
    if (a.isLinedUp !== b.isLinedUp) return a.isLinedUp ? -1 : 1;
    const pa = playerMap.get(a.playerId);
    const pb = playerMap.get(b.playerId);
    if (!pa || !pb) return 0;
    if (posOrder[pa.position] !== posOrder[pb.position]) {
      return posOrder[pa.position] - posOrder[pb.position];
    }
    return pb.marketValue - pa.marketValue;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Pizarra Táctica y Plantilla
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Mi Equipo — {activeUser.teamName}
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {myRoster.length} jugadores · {starters.length}/11 titulares · Valor total:{" "}
            <strong className="text-slate-700">{formatEuros(totalSquadValue)}</strong>
            {starters.length < 11 && (
              <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                {11 - starters.length} hueco(s) vacío(s): -{(11 - starters.length) * 4} pts
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeUser.playoffLocksRemaining > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
              {activeUser.playoffLocksRemaining} Candado(s) de Playoffs
            </span>
          )}
          <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
            <span className="text-xs font-medium text-slate-500">Formación:</span>
            {FORMATION_KEYS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => notify(setFormation(f))}
                className={`rounded px-2 py-1 text-xs font-semibold tabular-nums ${
                  currentFormation === f
                    ? "bg-[#14532D] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Pizarra Táctica 2D + Banquillo lateral */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TacticalPitch
            formation={currentFormation}
            starters={starters}
            playerMap={playerMap}
            editable
            onBenchPlayer={(pid) => notify(toggleLineupPlayer(pid))}
            captainPlayerId={myCaptainId}
            captainMultipliers={state.settings.captainMultipliers}
            coachTeamShort={myCoach?.teamShort ?? null}
          />
          <p className="mt-2 text-[11px] text-slate-500">
            Pulsa sobre cualquier jugador para abrir su ficha. Límite de club en el 11:{" "}
            <strong>máx. {state.settings.maxSameClubInLineup}</strong> del mismo equipo real.
          </p>
        </div>

        <div className="space-y-4 lg:col-span-5">
          {/* Mi Entrenador (si módulo activo) */}
          {state.settings.coachesEnabled && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Mi Entrenador (+20%)</h2>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Máx. 1 en propiedad
                </span>
              </div>
              {myCoach && myCoachEntry ? (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                  <Link
                    href={`/entrenador/${myCoach.id}`}
                    className="group flex items-center gap-2.5 min-w-0"
                  >
                    <PlayerAvatar
                      photoUrl={myCoach.photoUrl}
                      name={myCoach.name}
                      teamShort={myCoach.teamShort}
                      teamLogoUrl={myCoach.teamLogoUrl}
                      teamName={myCoach.teamName}
                      size="sm"
                      showCrest
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                        {myCoach.name}
                      </p>
                      <p className="text-[11px] text-slate-600 tabular-nums">
                        {myCoach.teamName} · Cláusula{" "}
                        <strong className="text-[#14532D]">
                          {formatEuros(myCoachEntry.secretClause)}
                        </strong>
                      </p>
                    </div>
                  </Link>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRaisingTarget({ type: "coach", id: myCoach.id });
                        setRaiseMillions("2");
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <TrendingUp className="h-3 w-3 text-[#14532D]" />
                      Subir
                    </button>
                    <button
                      type="button"
                      onClick={() => notify(releaseCoach())}
                      className="rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      Liberar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-center justify-between rounded-md border border-dashed border-slate-300 bg-slate-50 p-3 text-xs">
                  <span className="text-slate-600">Sin entrenador asignado.</span>
                  <Link
                    href="/mercado"
                    className="rounded bg-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1B4332]"
                  >
                    Fichar en Mercado
                  </Link>
                </div>
              )}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Banquillo ({bench.length})
              </h2>
              <span className="text-[11px] text-slate-500">
                {state.settings.activeBenchEnabled ? "Elige 1 Suplente Activo (80%)" : "Pulsa Alinear"}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {bench.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  No tienes jugadores en el banquillo.
                </p>
              ) : (
                bench.map((entry) => {
                  const p = playerMap.get(entry.playerId);
                  if (!p) return null;
                  const isActiveBench = myActiveBenchId === p.id;
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                        isActiveBench ? "bg-amber-50/70" : ""
                      }`}
                    >
                      <Link
                        href={`/jugador/${p.id}`}
                        className="group flex min-w-0 items-center gap-2.5"
                      >
                        <PlayerAvatar
                          photoUrl={p.photoUrl}
                          name={p.name}
                          teamShort={p.teamShort}
                          teamLogoUrl={p.teamLogoUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <PositionBadge position={p.position} compact />
                            <p className="truncate font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                              {p.name}
                            </p>
                            {isActiveBench && (
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                                80%
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                            <TeamCrest teamShort={p.teamShort} logoUrl={p.teamLogoUrl} size={14} />
                            <span>{formatEuros(p.marketValue)}</span>
                            <span>·</span>
                            <span>{p.totalPoints} pts</span>
                          </div>
                        </div>
                      </Link>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {state.settings.activeBenchEnabled && (
                          <button
                            type="button"
                            onClick={() => notify(setActiveBench(isActiveBench ? null : p.id))}
                            className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                              isActiveBench
                                ? "border-amber-400 bg-amber-100 text-amber-950"
                                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {isActiveBench ? "Activo 80%" : "80%"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => notify(toggleLineupPlayer(p.id))}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-[#14532D] hover:bg-[#14532D] hover:text-white"
                        >
                          <UserPlus className="h-3 w-3" />
                          Alinear
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Lock className="h-4 w-4 text-[#14532D]" strokeWidth={1.75} />
              Privacidad de cláusulas y saldo
            </div>
            <p className="leading-relaxed">
              Tanto tus <strong>cláusulas</strong> como tu <strong>presupuesto</strong> son
              estrictamente privados. Los rivales solo pueden tantear a ciegas pagando un{" "}
              <strong>5%</strong> de comisión.
            </p>
            <p className="leading-relaxed">
              Subir una cláusula cuesta <strong>0,5€ por cada 1€</strong> de subida (ratio 1:2), sin
              salarios semanales.
            </p>
          </div>
        </div>
      </div>

      {/* Tabla completa de plantilla */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Plantilla Completa y Cláusulas
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Saldo disponible:{" "}
            <strong className="text-slate-800">{formatEuros(activeUser.budget)}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Pos</th>
                <th className="px-4 py-2.5">Jugador</th>
                <th className="px-3 py-2.5 text-center">Rol</th>
                <th className="px-3 py-2.5 text-right">Valor</th>
                <th className="px-3 py-2.5 text-center">Últ. J</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">Cláusula</th>
                <th className="px-3 py-2.5">Protección</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRoster.map((entry) => {
                const p = playerMap.get(entry.playerId);
                if (!p) return null;
                const diff = p.marketValue - p.previousMarketValue;
                const locked = isClauseLocked(entry, state.simulatedDate);

                return (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <PositionBadge position={p.position} compact />
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={`/jugador/${p.id}`} className="group flex items-center gap-2.5">
                        <PlayerAvatar
                          photoUrl={p.photoUrl}
                          name={p.name}
                          teamShort={p.teamShort}
                          teamLogoUrl={p.teamLogoUrl}
                          size="sm"
                        />
                        <div>
                          <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                            {p.name}
                          </p>
                          <div className="flex items-center gap-1 text-[11px] text-slate-500">
                            <TeamCrest teamShort={p.teamShort} logoUrl={p.teamLogoUrl} size={14} />
                            <span>{p.teamName}</span>
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => notify(toggleLineupPlayer(p.id))}
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          entry.isLinedUp
                            ? "bg-[#14532D] text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {entry.isLinedUp ? "Titular" : "Suplente"}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <p className="font-semibold text-slate-900">{formatEuros(p.marketValue)}</p>
                      {diff !== 0 && (
                        <p
                          className={`inline-flex items-center text-[10px] font-medium ${
                            diff > 0 ? "text-emerald-700" : "text-red-600"
                          }`}
                        >
                          {diff > 0 ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="h-3 w-3" />
                          )}
                          {formatEuros(Math.abs(diff))}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <PointsPill points={p.lastPoints} size="sm" />
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-800 tabular-nums">
                      {p.totalPoints}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#14532D] tabular-nums">
                      {formatEuros(entry.secretClause)}
                    </td>
                    <td className="px-3 py-2.5 text-[11px]">
                      {entry.isPlayoffProtected ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                          <ShieldCheck className="h-3 w-3" />
                          Candado
                        </span>
                      ) : locked && entry.clauseLockedUntil ? (
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Lock className="h-3 w-3 text-slate-400" />
                          Hasta {formatShortDate(entry.clauseLockedUntil)}
                        </span>
                      ) : (
                        <span className="text-slate-400">Abierta</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {state.settings.captainsEnabled && entry.isLinedUp && (
                          <button
                            type="button"
                            onClick={() => notify(setCaptain(p.id))}
                            title={`Designar Capitán (×${state.settings.captainMultipliers[p.position]})`}
                            className={`rounded border px-2 py-1 text-[11px] font-bold tabular-nums ${
                              myCaptainId === p.id
                                ? "border-amber-400 bg-amber-100 text-amber-950"
                                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {myCaptainId === p.id
                              ? `C ×${state.settings.captainMultipliers[p.position]}`
                              : "C"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRaisingTarget({ type: "player", id: p.id });
                            setRaiseMillions("2");
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <TrendingUp className="h-3 w-3 text-[#14532D]" />
                          Subir
                        </button>
                        {activeUser.playoffLocksRemaining > 0 && !entry.isPlayoffProtected && (
                          <button
                            type="button"
                            onClick={() => notify(togglePlayoffLock(p.id))}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <Shield className="h-3 w-3" />
                            Candado
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => notify(toggleListPlayerForSale(p.id))}
                          title={
                            entry.isListedForSale
                              ? "Retirar jugador del mercado de ventas"
                              : "Poner en venta (recibirás ofertas de rivales y de La Máquina ±5%)"
                          }
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                            entry.isListedForSale
                              ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                              : "border-red-200 bg-white text-red-700 hover:bg-red-50"
                          }`}
                        >
                          <UserMinus className="h-3 w-3" />
                          {entry.isListedForSale ? "En venta" : "Poner en venta"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal para subir cláusula propia (jugadores y entrenador) */}
      {raisingTarget && (() => {
        const isCoach = raisingTarget.type === "coach";
        const currentClause = isCoach
          ? myCoachEntry?.secretClause
          : myRoster.find((r) => r.playerId === raisingTarget.id)?.secretClause;
        const targetName = isCoach
          ? myCoach?.name
          : playerMap.get(raisingTarget.id)?.name;
        if (currentClause === undefined || !targetName) return null;

        const inc = Math.max(0, Math.round(parseFloat(raiseMillions.replace(",", ".")) * 1_000_000) || 0);
        const cost = calculateClauseRaiseCost(inc, state.settings.clauseRaiseCostRatio);
        const ratioPct = Math.round(state.settings.clauseRaiseCostRatio * 100);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
            <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Subir cláusula de {targetName}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Cláusula actual:{" "}
                  <strong className="text-slate-800 tabular-nums">
                    {formatEuros(currentClause)}
                  </strong>{" "}
                  · Coste: {state.settings.clauseRaiseCostRatio.toFixed(2).replace(".", ",")}€ por cada 1€ de subida.
                </p>
              </div>

              <form onSubmit={handleConfirmRaise} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Incremento de cláusula (en millones de €)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={raiseMillions}
                    onChange={(e) => setRaiseMillions(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#14532D] focus:outline-none"
                    required
                  />
                  <div className="mt-2 flex gap-1.5">
                    {[1, 2, 5, 10].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setRaiseMillions(String(m))}
                        className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 tabular-nums"
                      >
                        +{m} M€
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Nueva cláusula</span>
                    <span className="font-bold text-[#14532D] tabular-nums">
                      {formatEuros(currentClause + inc)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Coste inmediato ({ratioPct}%)</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatEuros(cost)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRaisingTarget(null)}
                    className="rounded-md border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-[#14532D] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                  >
                    Confirmar subida
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
