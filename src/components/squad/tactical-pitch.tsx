"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownToLine } from "lucide-react";
import { FormationKey, Player, Position, RosterEntry } from "@/lib/types";
import { FORMATIONS } from "@/lib/rules";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { PointsPill } from "@/components/ui/points-badge";

interface TacticalPitchProps {
  formation: FormationKey;
  starters: RosterEntry[];
  playerMap: Map<string, Player>;
  editable?: boolean;
  onBenchPlayer?: (playerId: string) => void;
  captainPlayerId?: string | null;
  captainMultipliers?: Record<Position, number>;
  coachTeamShort?: string | null;
}

export function TacticalPitch({
  formation,
  starters,
  playerMap,
  editable = false,
  onBenchPlayer,
  captainPlayerId = null,
  captainMultipliers,
  coachTeamShort = null,
}: TacticalPitchProps) {
  const limits = FORMATIONS[formation];

  const startersByPos: Record<Position, RosterEntry[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const r of starters) {
    const p = playerMap.get(r.playerId);
    if (p) startersByPos[p.position].push(r);
  }

  const renderRow = (entries: RosterEntry[], expectedCount: number, label: string) => {
    const emptySlots = Math.max(0, expectedCount - entries.length);
    return (
      <div className="flex items-center justify-around gap-2 px-3">
        {entries.map((entry) => {
          const p = playerMap.get(entry.playerId);
          if (!p) return null;
          const isCaptain = captainPlayerId === p.id;
          const hasSynergy = Boolean(coachTeamShort && coachTeamShort === p.teamShort);
          const capMult = captainMultipliers?.[p.position];

          return (
            <div
              key={entry.id}
              className={`group relative flex w-[108px] flex-col items-center rounded-md border px-2 py-2 text-center text-white transition-colors hover:border-white/70 hover:bg-[#0B2D19] ${
                isCaptain
                  ? "border-amber-400 bg-[#0F3D22]/95"
                  : "border-white/20 bg-[#0F3D22]/85"
              }`}
            >
              {isCaptain && (
                <span
                  title={`Capitán (×${capMult ?? 1})`}
                  className="absolute left-1 top-1 rounded bg-amber-400 px-1 py-0.5 text-[9px] font-extrabold leading-none text-slate-950 tabular-nums"
                >
                  C{capMult ? ` ×${capMult}` : ""}
                </span>
              )}
              {hasSynergy && !isCaptain && (
                <span
                  title="Sinergia de entrenador (+20%)"
                  className="absolute left-1 top-1 rounded bg-emerald-400/90 px-1 py-0.5 text-[9px] font-bold leading-none text-slate-950 tabular-nums"
                >
                  +20%
                </span>
              )}
              {editable && onBenchPlayer && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBenchPlayer(p.id);
                  }}
                  title="Mover al banquillo"
                  className="absolute right-1 top-1 rounded bg-black/35 p-1 text-white/80 opacity-0 transition-opacity hover:bg-black/60 hover:text-white group-hover:opacity-100"
                >
                  <ArrowDownToLine className="h-3 w-3" />
                </button>
              )}

              <Link
                href={`/jugador/${p.id}`}
                className="flex w-full flex-col items-center"
                title={`Ver ficha de ${p.name}`}
              >
                {/* Foto del jugador + escudito del equipo */}
                <PlayerAvatar
                  photoUrl={p.photoUrl}
                  name={p.name}
                  teamShort={p.teamShort}
                  teamLogoUrl={p.teamLogoUrl}
                  teamName={p.teamName}
                  size="md"
                  showCrest
                />

                {/* Nombre */}
                <p className="mt-1.5 w-full truncate text-[12px] font-semibold leading-tight text-white">
                  {p.shortName}
                </p>

                {/* Puntos más grandes con código de color (>=5 verde, 0-4 amarillo, <0 rojo) */}
                <div className="mt-1.5">
                  <PointsPill points={p.lastPoints} size="pitch" />
                </div>
              </Link>
            </div>
          );
        })}

        {Array.from({ length: emptySlots }).map((_, i) => (
          <div
            key={`empty_${label}_${i}`}
            className="flex h-[106px] w-[104px] flex-col items-center justify-center rounded-md border border-dashed border-white/35 bg-white/5 text-[11px] font-medium text-white/75"
          >
            Vacío ({label})
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-[#14532D] py-6">
      {/* Líneas tácticas 2D planas */}
      <div className="pointer-events-none absolute inset-3 rounded border border-white/30" />
      <div className="pointer-events-none absolute left-3 right-3 top-1/2 h-px bg-white/30" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
      <div className="pointer-events-none absolute left-1/2 top-3 h-14 w-44 -translate-x-1/2 border-b border-l border-r border-white/30" />
      <div className="pointer-events-none absolute bottom-3 left-1/2 h-14 w-44 -translate-x-1/2 border-l border-r border-t border-white/30" />

      <div className="relative z-10 flex min-h-[470px] flex-col justify-between gap-4">
        {renderRow(startersByPos.FWD, limits.FWD, "DEL")}
        {renderRow(startersByPos.MID, limits.MID, "MED")}
        {renderRow(startersByPos.DEF, limits.DEF, "DEF")}
        {renderRow(startersByPos.GK, 1, "POR")}
      </div>
    </div>
  );
}
