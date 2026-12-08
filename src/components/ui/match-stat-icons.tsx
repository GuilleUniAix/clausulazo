"use client";

import React from "react";
import { PlayerMatchStat } from "@/lib/types";

export function SoccerBallIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.8" />
      <polygon points="12,7.2 15.8,9.9 14.3,14.3 9.7,14.3 8.2,9.9" fill="#0F172A" />
      <path
        d="M12 2.5v4.7M21 9.1l-5.2.8M17.8 19.3l-3.5-5M6.2 19.3l3.5-5M3 9.1l5.2.8"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FootballBootIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 15.5V8.5c0-.6.5-1 1.1-.9l2.9.6c.4.1.8.4 1 .8l1.2 2.2c.3.5.8.9 1.4 1l6.4 1.3c1.2.2 2 1.2 2 2.4v.6c0 .6-.4 1-1 1H5c-.6 0-1-.4-1-1z"
        fill="#14532D"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 17.5v2M10.5 17.5v2M14.5 17.5v2M18 17.5v2"
        stroke="#0F172A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MatchCardIcon({
  color,
  className = "h-3.5 w-2.5",
}: {
  color: "yellow" | "red";
  className?: string;
}) {
  const fill = color === "yellow" ? "#FACC15" : "#DC2626";
  const stroke = color === "yellow" ? "#A16207" : "#991B1B";
  return (
    <svg viewBox="0 0 14 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="2"
        y="1.5"
        width="10"
        height="15"
        rx="1.8"
        transform="rotate(-7 7 9)"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function DoubleYellowCardIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="2"
        y="3"
        width="8.5"
        height="13"
        rx="1.5"
        transform="rotate(-10 6 9.5)"
        fill="#FACC15"
        stroke="#A16207"
        strokeWidth="1.2"
      />
      <rect
        x="7.5"
        y="1.5"
        width="8.5"
        height="13"
        rx="1.5"
        transform="rotate(6 11.75 8)"
        fill="#DC2626"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
    </svg>
  );
}

interface MatchStatIconsProps {
  stat: Pick<PlayerMatchStat, "goals" | "assists" | "yellowCard" | "doubleYellowCard" | "redCard">;
  showZero?: boolean;
}

export function MatchStatIcons({ stat }: MatchStatIconsProps) {
  const hasAny =
    stat.goals > 0 || stat.assists > 0 || stat.yellowCard || stat.doubleYellowCard || stat.redCard;
  if (!hasAny) return null;

  return (
    <span className="inline-flex items-center gap-1.5">
      {stat.goals > 0 && (
        <span
          title={`${stat.goals} gol${stat.goals > 1 ? "es" : ""}`}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-800 tabular-nums"
        >
          <SoccerBallIcon className="h-3.5 w-3.5" />
          {stat.goals > 1 && <span>×{stat.goals}</span>}
        </span>
      )}
      {stat.assists > 0 && (
        <span
          title={`${stat.assists} asistencia${stat.assists > 1 ? "s" : ""}`}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#14532D] tabular-nums"
        >
          <FootballBootIcon className="h-3.5 w-3.5" />
          {stat.assists > 1 && <span>×{stat.assists}</span>}
        </span>
      )}
      {stat.doubleYellowCard ? (
        <span title="Doble amarilla (-3 pts)" className="inline-flex items-center">
          <DoubleYellowCardIcon />
        </span>
      ) : (
        <>
          {stat.yellowCard && (
            <span title="Tarjeta amarilla" className="inline-flex items-center">
              <MatchCardIcon color="yellow" />
            </span>
          )}
          {stat.redCard && (
            <span title="Roja directa (-6 pts)" className="inline-flex items-center">
              <MatchCardIcon color="red" />
            </span>
          )}
        </>
      )}
    </span>
  );
}
