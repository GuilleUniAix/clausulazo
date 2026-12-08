"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronUp, Swords } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { PositionBadge } from "@/components/ui/position-badge";
import { TeamCrest } from "@/components/ui/team-crest";
import { PointsPill } from "@/components/ui/points-badge";
import { formatFantasyScore } from "@/lib/rules";

export default function JornadaPage() {
  const { state, activeUser, playerMap, profileMap } = useLeague();
  const [selectedRound, setSelectedRound] = useState<number>(state.currentRound);
  const [expandedFixtureId, setExpandedFixtureId] = useState<string | null>(null);

  // Mantener sincronizado si el usuario salta a una jornada más alta
  const rounds = useMemo(
    () => [...state.matchdays].sort((a, b) => b.roundNumber - a.roundNumber),
    [state.matchdays]
  );

  const activeRound = rounds.some((r) => r.roundNumber === selectedRound)
    ? selectedRound
    : state.currentRound;

  const matchday = state.matchdays.find((m) => m.roundNumber === activeRound);
  const fixtures = state.fixtures.filter((f) => f.roundNumber === activeRound);

  const stageLabel = (stage: string) => {
    switch (stage) {
      case "quarterfinal":
        return "Cuartos de Final";
      case "semifinal":
        return "Semifinal";
      case "final":
        return "Gran Final";
      default:
        return "Liga Regular 1v1";
    }
  };

  const renderUserBreakdown = (userId: string) => {
    if (!matchday) return null;
    const snap = state.lineupSnapshots.find(
      (s) => s.matchdayId === matchday.id && s.userId === userId
    );

    if (snap?.hadNegativeBudget) {
      return (
        <div className="flex items-center gap-2 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Empezó la jornada con saldo negativo (0 puntos).
        </div>
      );
    }

    const playerIds =
      snap?.playerIds ??
      state.rosters.filter((r) => r.userId === userId && r.isLinedUp).map((r) => r.playerId);

    if (playerIds.length === 0) {
      return <p className="text-xs text-slate-500">Sin jugadores alineados.</p>;
    }

    return (
      <div className="divide-y divide-slate-100 rounded border border-slate-200 bg-white">
        {playerIds.map((pid) => {
          const pl = playerMap.get(pid);
          if (!pl) return null;
          const stat = matchday.statsByPlayer[pid];
          return (
            <div
              key={pid}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50"
            >
              <div className="flex items-center gap-2 min-w-0">
                <PositionBadge position={pl.position} compact />
                <TeamCrest teamShort={pl.teamShort} logoUrl={pl.teamLogoUrl} size={15} />
                <Link
                  href={`/jugador/${pl.id}`}
                  className="truncate font-medium text-slate-800 hover:text-[#14532D] hover:underline"
                >
                  {pl.shortName}
                </Link>
                {stat && (
                  <span className="text-[10px] text-slate-500 tabular-nums">
                    {stat.minutesPlayed > 0 ? `Nota ${stat.rating.toFixed(1)}` : "Sin jugar"}
                    {stat.goals > 0 ? ` · ${stat.goals}G` : ""}
                    {stat.assists > 0 ? ` · ${stat.assists}A` : ""}
                    {stat.cleanSheet && (pl.position === "GK" || pl.position === "DEF") && stat.minutesPlayed >= 60
                      ? " · P.Cero"
                      : ""}
                    {stat.yellowCard ? " · TA" : ""}
                    {stat.redCard ? " · TR" : ""}
                  </span>
                )}
              </div>
              {stat ? (
                <PointsPill points={stat.points} size="sm" />
              ) : (
                <span className="shrink-0 font-bold text-slate-400 tabular-nums">—</span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Enfrentamientos Directos (Head-to-Head)
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Jornada {activeRound}
          </h1>
          <p className="text-xs text-slate-500">
            Victoria: 3 pts + 1 M€ · Empate exacto: 1 pt · Prima: 100.000€ por punto fantasy.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Jornada:</label>
          <select
            value={activeRound}
            onChange={(e) => setSelectedRound(Number(e.target.value))}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 tabular-nums"
          >
            {rounds.map((r) => (
              <option key={r.id} value={r.roundNumber}>
                Jornada {r.roundNumber} (
                {r.status === "finished"
                  ? "Finalizada"
                  : r.status === "live"
                  ? "En juego"
                  : "Próxima"}
                )
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tarjetas de duelos 1v1 */}
      <div className="grid grid-cols-1 gap-4">
        {fixtures.map((f) => {
          const home = profileMap.get(f.homeUserId);
          const away = profileMap.get(f.awayUserId);
          if (!home || !away) return null;

          const involvesMe = f.homeUserId === activeUser.id || f.awayUserId === activeUser.id;
          const isFinished = f.homeScore !== null && f.awayScore !== null;
          const homeWon = isFinished && (f.homeScore ?? 0) > (f.awayScore ?? 0);
          const awayWon = isFinished && (f.awayScore ?? 0) > (f.homeScore ?? 0);
          const expanded = expandedFixtureId === f.id;

          return (
            <div
              key={f.id}
              className={`rounded-lg border bg-white ${
                involvesMe ? "border-[#14532D]" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <Swords className="h-3.5 w-3.5 text-[#14532D]" />
                  <span>{stageLabel(f.stage)}</span>
                  {involvesMe && (
                    <span className="rounded bg-[#14532D] px-1.5 py-0.5 text-[10px] text-white">
                      Tu duelo
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedFixtureId(expanded ? null : f.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {expanded ? "Ocultar alineaciones" : "Ver alineaciones y puntos"}
                  {expanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <div className="grid grid-cols-11 items-center border-t border-slate-100 px-5 py-4">
                {/* Local */}
                <div className="col-span-4 text-right">
                  <Link
                    href={home.id === activeUser.id ? "/equipo" : `/club/${home.id}`}
                    className={`text-sm font-bold hover:underline ${
                      homeWon ? "text-[#14532D]" : "text-slate-900"
                    }`}
                  >
                    {home.teamName}
                  </Link>
                  <p className="text-xs text-slate-500">{home.username}</p>
                </div>

                {/* Marcador */}
                <div className="col-span-3 flex items-center justify-center gap-2">
                  <span
                    className={`min-w-[48px] rounded border px-2.5 py-1.5 text-center text-lg font-bold tabular-nums ${
                      homeWon
                        ? "border-[#14532D] bg-[#14532D] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-900"
                    }`}
                  >
                    {formatFantasyScore(f.homeScore, state.settings.allowDecimals)}
                  </span>
                  <span className="text-xs font-bold text-slate-400">vs</span>
                  <span
                    className={`min-w-[48px] rounded border px-2.5 py-1.5 text-center text-lg font-bold tabular-nums ${
                      awayWon
                        ? "border-[#14532D] bg-[#14532D] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-900"
                    }`}
                  >
                    {formatFantasyScore(f.awayScore, state.settings.allowDecimals)}
                  </span>
                </div>

                {/* Visitante */}
                <div className="col-span-4 text-left">
                  <Link
                    href={away.id === activeUser.id ? "/equipo" : `/club/${away.id}`}
                    className={`text-sm font-bold hover:underline ${
                      awayWon ? "text-[#14532D]" : "text-slate-900"
                    }`}
                  >
                    {away.teamName}
                  </Link>
                  <p className="text-xs text-slate-500">{away.username}</p>
                </div>
              </div>

              {expanded && (
                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 bg-slate-50 p-5 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-700">
                      Once de {home.teamName}
                    </p>
                    {renderUserBreakdown(home.id)}
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-700">
                      Once de {away.teamName}
                    </p>
                    {renderUserBreakdown(away.id)}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
