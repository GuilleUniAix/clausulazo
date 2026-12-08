"use client";

import React, { useEffect, useState } from "react";
import { CLUB_STYLES, TeamCrest } from "./team-crest";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PlayerAvatar({
  photoUrl,
  name,
  teamShort,
  teamLogoUrl,
  teamName,
  size = "md",
  showCrest = false,
}: {
  photoUrl?: string | null;
  name: string;
  teamShort: string;
  teamLogoUrl?: string | null;
  teamName?: string;
  size?: "sm" | "md" | "lg";
  showCrest?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const club = CLUB_STYLES[teamShort] ?? {
    primary: "#14532D",
    secondary: "#FFFFFF",
    pattern: "solid",
  };
  const jerseyColor = club.primary === "#FFFFFF" ? club.secondary : club.primary;
  const initials = getInitials(name);

  const dims =
    size === "sm"
      ? "h-8 w-8 text-[10px]"
      : size === "lg"
      ? "h-16 w-16 text-lg"
      : "h-12 w-12 text-xs";

  const crestSize = size === "lg" ? 20 : size === "md" ? 15 : 12;

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white select-none ${dims}`}
      >
        {photoUrl && !imgFailed ? (
          <img
            src={photoUrl}
            alt={name}
            className="h-full w-full object-cover object-top"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <svg
            viewBox="0 0 64 64"
            className="h-full w-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <rect width="64" height="64" fill="#E2E8F0" />
            <path
              d="M10 64C12 50 20 44 32 44C44 44 52 50 54 64H10Z"
              fill={jerseyColor}
            />
            <path
              d="M27 40H37V47C37 49 34.8 50.5 32 50.5C29.2 50.5 27 49 27 47V40Z"
              fill="#CBD5E1"
            />
            <circle cx="32" cy="26" r="12" fill="#94A3B8" />
            <text
              x="32"
              y="58"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="11"
              fontWeight="700"
              fontFamily="sans-serif"
              opacity="0.95"
            >
              {initials}
            </text>
          </svg>
        )}
      </div>

      {showCrest && (
        <div className="absolute -bottom-0.5 -right-1 flex items-center justify-center rounded-full border border-slate-200 bg-white p-0.5 shadow-sm">
          <TeamCrest
            teamShort={teamShort}
            logoUrl={teamLogoUrl}
            size={crestSize}
            title={teamName ?? teamShort}
          />
        </div>
      )}
    </div>
  );
}
