"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Lock, ShieldAlert, Sparkles } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { PositionBadge } from "@/components/ui/position-badge";
import { CoachClausulazoModal } from "@/components/modals/coach-clausulazo-modal";

export default function CoachDetailPage() {
  const params = useParams<{ coachId: string }>();
  const router = useRouter();
  const { state, activeUser, coachMap, profileMap, toggleCoachWatchlist } = useLeague();
  const [showClauseModal, setShowClauseModal] = useState(false);

  const coach = coachMap.get(params.coachId);
  if (!coach) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
        Entrenador no encontrado.{" "}
        <button onClick={() => router.back()} className="font-semibold text-[#14532D] underline">
          Volver
        </button>
      </div>
    );
  }

  const rosterEntry = state.coachRosters.find((c) => c.coachId === coach.id);
  const owner = rosterEntry ? profileMap.get(rosterEntry.userId) : null;
  const isMine = owner?.id === activeUser.id;
  const isRival = Boolean(owner && !isMine);
  const locked = Boolean(
    rosterEntry?.clauseLockedUntil &&
      new Date(rosterEntry.clauseLockedUntil).getTime() > new Date(state.simulatedDate).getTime()
  );
  const inMarketToday = state.coachMarketIds.includes(coach.id);
  const isWatched = (state.coachWatchlists?.[activeUser.id] ?? []).includes(coach.id);

  // Jugadores del mismo club real que reciben +20% con este entrenador
  const clubPlayers = state.players
    .filter((p) => p.teamShort === coach.teamShort)
    .sort((a, b) => b.marketValue - a.marketValue);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Volver"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <PlayerAvatar
              photoUrl={coach.photoUrl}
              name={coach.name}
              teamShort={coach.teamShort}
              teamLogoUrl={coach.teamLogoUrl}
              teamName={coach.teamName}
              size="lg"
              showCrest
            />

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                  Entrenador
                </span>
                <h1 className="text-xl font-bold tracking-tight text-slate-900">{coach.name}</h1>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-800">{coach.teamName}</span>
                <span>·</span>
                {owner ? (
                  <span>
                    En propiedad de{" "}
                    <Link
                      href={isMine ? "/equipo" : `/club/${owner.id}`}
                      className="font-semibold text-[#14532D] hover:underline"
                    >
                      {owner.teamName} ({owner.username})
                    </Link>
                  </span>
                ) : inMarketToday ? (
                  <Link href="/mercado" className="font-semibold text-[#14532D] hover:underline">
                    En el Mercado hoy (disponible para puja)
                  </Link>
                ) : (
                  <span className="text-slate-500">Agente libre</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleCoachWatchlist(coach.id)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold ${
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
                  ? `Bloqueado hasta ${formatShortDate(rosterEntry.clauseLockedUntil!)}`
                  : "Intentar Clausulazo"}
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 text-xs">
          <div>
            <p className="text-[11px] text-slate-500">Valor de Mercado</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {formatEuros(coach.marketValue)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Efecto de Sinergia</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-bold text-[#14532D]">
              <Sparkles className="h-4 w-4" />
              +20% a tus jugadores de {coach.teamName}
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

      {/* Jugadores con sinergia +20% */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Jugadores de {coach.teamName} con Sinergia +20% ({clubPlayers.length})
          </h2>
          <p className="text-[11px] text-slate-500">
            Cualquier jugador de esta lista que esté en tu alineación recibe ×1.2 acumulados.
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {clubPlayers.map((pl) => {
            const pEntry = state.rosters.find((r) => r.playerId === pl.id);
            const pOwner = pEntry ? profileMap.get(pEntry.userId) : null;
            return (
              <Link
                key={pl.id}
                href={`/jugador/${pl.id}`}
                className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs hover:bg-slate-50"
              >
                <div className="flex items-center gap-2.5">
                  <PositionBadge position={pl.position} compact />
                  <PlayerAvatar
                    photoUrl={pl.photoUrl}
                    name={pl.name}
                    teamShort={pl.teamShort}
                    teamLogoUrl={pl.teamLogoUrl}
                    size="sm"
                  />
                  <div>
                    <p className="font-semibold text-slate-900">{pl.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {pOwner ? `En ${pOwner.teamName}` : "Agente libre"}
                    </p>
                  </div>
                </div>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatEuros(pl.marketValue)}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {showClauseModal && isRival && rosterEntry && owner && (
        <CoachClausulazoModal
          coach={coach}
          rosterEntry={rosterEntry}
          owner={owner}
          onClose={() => setShowClauseModal(false)}
        />
      )}
    </div>
  );
}
