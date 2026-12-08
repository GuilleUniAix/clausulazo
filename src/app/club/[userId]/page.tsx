"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Lock, ShieldAlert, ShieldCheck, Trophy } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { FormationKey, Player, Position, Profile, RosterEntry } from "@/lib/types";
import { formatFantasyScore, isClauseLocked } from "@/lib/rules";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { TeamCrest } from "@/components/ui/team-crest";
import { PointsPill } from "@/components/ui/points-badge";
import { TacticalPitch } from "@/components/squad/tactical-pitch";
import { ClausulazoModal } from "@/components/modals/clausulazo-modal";

export default function ClubProfilePage() {
  const params = useParams<{ userId: string }>();
  const router = useRouter();
  const { state, activeUser, standings, playerMap, profileMap } = useLeague();

  const [clauseTarget, setClauseTarget] = useState<{
    player: Player;
    rosterEntry: RosterEntry;
    owner: Profile;
  } | null>(null);

  const club = profileMap.get(params.userId);
  const standingIdx = standings.findIndex((s) => s.userId === params.userId);
  const standing = standingIdx >= 0 ? standings[standingIdx] : null;

  const roster = useMemo(
    () => state.rosters.filter((r) => r.userId === params.userId),
    [state.rosters, params.userId]
  );
  const starters = useMemo(() => roster.filter((r) => r.isLinedUp), [roster]);
  const formation: FormationKey = state.formations[params.userId] ?? "4-3-3";

  if (!club) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
        Club no encontrado.{" "}
        <button onClick={() => router.back()} className="font-semibold text-[#14532D] underline">
          Volver
        </button>
      </div>
    );
  }

  const isMe = club.id === activeUser.id;
  const posOrder: Record<Position, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  const sortedRoster = [...roster].sort((a, b) => {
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
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            aria-label="Volver"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span
            className="flex h-11 w-11 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={{ backgroundColor: club.accentColor }}
          >
            {club.initials}
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Perfil Público del Club
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {club.teamName}
            </h1>
            <p className="text-xs text-slate-500">
              Mánager: <strong className="text-slate-700">{club.username}</strong>
            </p>
          </div>
        </div>

        {isMe && (
          <Link
            href="/equipo"
            className="rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
          >
            Gestionar Mi Equipo
          </Link>
        )}
      </div>

      {/* KPIs públicos (sin saldo privado) */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Posición</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-bold text-slate-900 tabular-nums">
            <Trophy className="h-4 w-4 text-[#14532D]" />
            {standingIdx >= 0 ? `${standingIdx + 1}º` : "-"}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Puntos Liga (G-E-P)</p>
          <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
            {standing?.leaguePoints ?? 0}{" "}
            <span className="text-xs font-normal text-slate-500">
              ({standing?.wins ?? 0}-{standing?.draws ?? 0}-{standing?.losses ?? 0})
            </span>
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Puntos Fantasy</p>
          <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
            {formatFantasyScore(standing?.fantasyPoints ?? 0, state.settings.allowDecimals)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Valor de Plantilla</p>
          <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
            {formatEuros(standing?.squadValue ?? 0)}
          </p>
        </div>
      </div>

      {/* Once inicial público en pizarra 2D */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Alineación ({formation})
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {starters.length}/11 titulares
            </span>
          </div>
          <TacticalPitch
            formation={formation}
            starters={starters}
            playerMap={playerMap}
            editable={false}
          />
        </div>

        {/* Información pública / Resumen */}
        <div className="lg:col-span-5 space-y-4">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Plantilla ({roster.length} jugadores)
              </h2>
              <p className="text-[11px] text-slate-500">
                Pulsa cualquier jugador para ver su ficha o intenta un clausulazo a ciegas.
              </p>
            </div>
            <div className="max-h-[450px] divide-y divide-slate-100 overflow-y-auto">
              {sortedRoster.map((entry) => {
                const pl = playerMap.get(entry.playerId);
                if (!pl) return null;
                const locked = isClauseLocked(entry, state.simulatedDate);
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-slate-50"
                  >
                    <Link
                      href={`/jugador/${pl.id}`}
                      className="group flex min-w-0 items-center gap-2.5"
                    >
                      <PlayerAvatar
                        photoUrl={pl.photoUrl}
                        name={pl.name}
                        teamShort={pl.teamShort}
                        teamLogoUrl={pl.teamLogoUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <PositionBadge position={pl.position} compact />
                          <span className="truncate font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                            {pl.shortName}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                          <TeamCrest teamShort={pl.teamShort} logoUrl={pl.teamLogoUrl} size={14} />
                          <span>{formatEuros(pl.marketValue)}</span>
                          <span>·</span>
                          <span>{pl.totalPoints} pts</span>
                        </div>
                      </div>
                    </Link>

                    <div className="flex shrink-0 items-center gap-2">
                      <PointsPill points={pl.lastPoints} size="sm" />
                      {!isMe && (
                        entry.isPlayoffProtected ? (
                          <span
                            title="Protegido con Candado de Playoffs"
                            className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-900"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            Candado
                          </span>
                        ) : locked && entry.clauseLockedUntil ? (
                          <span
                            title={`Bloqueado hasta ${formatShortDate(entry.clauseLockedUntil)}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-500"
                          >
                            <Lock className="h-3 w-3" />
                            Bloq.
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setClauseTarget({ player: pl, rosterEntry: entry, owner: club })
                            }
                            className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Clausulazo
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {clauseTarget && (
        <ClausulazoModal
          player={clauseTarget.player}
          rosterEntry={clauseTarget.rosterEntry}
          owner={clauseTarget.owner}
          onClose={() => setClauseTarget(null)}
        />
      )}
    </div>
  );
}
