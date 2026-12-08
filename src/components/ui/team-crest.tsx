"use client";

import React, { useEffect, useState } from "react";

interface ClubStyle {
  primary: string;
  secondary: string;
  accent?: string;
  pattern: "solid" | "stripes" | "sash" | "half";
}

export const CLUB_STYLES: Record<string, ClubStyle> = {
  RMA: { primary: "#FFFFFF", secondary: "#1D4ED8", accent: "#D97706", pattern: "sash" },
  BAR: { primary: "#A50044", secondary: "#004D98", accent: "#EDBB00", pattern: "stripes" },
  ATM: { primary: "#CB3524", secondary: "#FFFFFF", accent: "#1E3A8A", pattern: "stripes" },
  ATH: { primary: "#EE2523", secondary: "#FFFFFF", accent: "#111827", pattern: "stripes" },
  RSO: { primary: "#0067B1", secondary: "#FFFFFF", accent: "#004B87", pattern: "stripes" },
  VAL: { primary: "#FFFFFF", secondary: "#111827", accent: "#F97316", pattern: "half" },
  GET: { primary: "#005999", secondary: "#003F6E", accent: "#FFFFFF", pattern: "solid" },
  GIR: { primary: "#CD2534", secondary: "#FFFFFF", accent: "#1E293B", pattern: "stripes" },
  OSA: { primary: "#D91A21", secondary: "#0A346F", accent: "#F59E0B", pattern: "half" },
  BET: { primary: "#0BB363", secondary: "#FFFFFF", accent: "#065F46", pattern: "stripes" },
  RAY: { primary: "#FFFFFF", secondary: "#E51C24", accent: "#111827", pattern: "sash" },
  VIL: { primary: "#FFE667", secondary: "#005187", accent: "#B45309", pattern: "solid" },
  CEL: { primary: "#8AC3EE", secondary: "#FFFFFF", accent: "#B91C1C", pattern: "solid" },
  SEV: { primary: "#FFFFFF", secondary: "#D4001F", accent: "#D97706", pattern: "sash" },
  MLL: { primary: "#E20613", secondary: "#111827", accent: "#F59E0B", pattern: "half" },
  ALA: { primary: "#00529F", secondary: "#FFFFFF", accent: "#1E3A8A", pattern: "stripes" },
  ESP: { primary: "#007FC8", secondary: "#FFFFFF", accent: "#F59E0B", pattern: "stripes" },
  LEV: { primary: "#A50044", secondary: "#004D98", accent: "#F59E0B", pattern: "stripes" },
  ELC: { primary: "#FFFFFF", secondary: "#16A34A", accent: "#15803D", pattern: "sash" },
  DEP: { primary: "#00529F", secondary: "#FFFFFF", accent: "#1D4ED8", pattern: "stripes" },
  MAL: { primary: "#38BDF8", secondary: "#FFFFFF", accent: "#0284C7", pattern: "stripes" },
  RAC: { primary: "#FFFFFF", secondary: "#16A34A", accent: "#111827", pattern: "half" },
};

export function TeamCrest({
  teamShort,
  logoUrl,
  size = 18,
  title,
}: {
  teamShort: string;
  logoUrl?: string | null;
  size?: number;
  title?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  if (logoUrl && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt={title ?? teamShort}
        title={title ?? teamShort}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 object-contain"
        onError={() => setImgFailed(true)}
      />
    );
  }

  const style = CLUB_STYLES[teamShort] ?? {
    primary: "#334155",
    secondary: "#CBD5E1",
    pattern: "solid",
  };
  const clipId = `crest_${teamShort}_${size}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label={title ?? teamShort}
    >
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={clipId}>
          <path d="M12 2L4 5V11.5C4 16.5 7.4 20.6 12 22C16.6 20.6 20 16.5 20 11.5V5L12 2Z" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <rect x="2" y="2" width="20" height="20" fill={style.primary} />
        {style.pattern === "stripes" && (
          <>
            <rect x="6" y="2" width="3" height="20" fill={style.secondary} />
            <rect x="12" y="2" width="3" height="20" fill={style.secondary} />
            <rect x="18" y="2" width="3" height="20" fill={style.secondary} />
          </>
        )}
        {style.pattern === "half" && (
          <rect x="12" y="2" width="10" height="20" fill={style.secondary} />
        )}
        {style.pattern === "sash" && (
          <path d="M2 18L18 2H22L6 22H2V18Z" fill={style.secondary} />
        )}
        {style.accent && (
          <rect x="2" y="2" width="20" height="3.2" fill={style.accent} opacity="0.9" />
        )}
      </g>

      <path
        d="M12 2L4 5V11.5C4 16.5 7.4 20.6 12 22C16.6 20.6 20 16.5 20 11.5V5L12 2Z"
        stroke="#0F172A"
        strokeOpacity="0.28"
        strokeWidth="1.25"
      />
    </svg>
  );
}
