import React from "react";

export function getPointsColorClasses(points: number): string {
  if (points >= 10) {
    return "bg-[#2563EB] text-white";
  }
  if (points >= 5) {
    return "bg-[#16A34A] text-white";
  }
  if (points >= 0) {
    return "bg-[#EAB308] text-slate-950";
  }
  return "bg-[#DC2626] text-white";
}

export function PointsPill({
  points,
  size = "sm",
}: {
  points: number;
  size?: "sm" | "pitch" | "lg";
}) {
  const color = getPointsColorClasses(points);
  const sizeClass =
    size === "pitch"
      ? "min-w-[30px] px-2 py-0.5 text-sm font-bold rounded"
      : size === "lg"
      ? "min-w-[38px] px-2.5 py-1 text-base font-bold rounded-md"
      : "min-w-[26px] px-1.5 py-0.5 text-xs font-bold rounded";

  return (
    <span className={`inline-flex items-center justify-center tabular-nums leading-none ${color} ${sizeClass}`}>
      {points}
    </span>
  );
}
