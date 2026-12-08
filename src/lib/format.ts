import { Position } from "./types";

export function formatEuros(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000;
    const formatted = millions % 1 === 0 ? millions.toFixed(0) : millions.toFixed(2).replace(/\.?0+$/, "");
    return `${sign}${formatted.replace(".", ",")} M€`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000).toLocaleString("es-ES")} mil €`;
  }
  return `${sign}${Math.round(abs).toLocaleString("es-ES")} €`;
}

export function formatEurosExact(amount: number): string {
  return `${Math.round(amount).toLocaleString("es-ES")} €`;
}

export function positionLabel(pos: Position): string {
  switch (pos) {
    case "GK":
      return "POR";
    case "DEF":
      return "DEF";
    case "MID":
      return "MED";
    case "FWD":
      return "DEL";
  }
}

export function positionBadgeClasses(pos: Position): string {
  switch (pos) {
    case "GK":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "DEF":
      return "bg-blue-50 text-blue-800 border-blue-200";
    case "MID":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "FWD":
      return "bg-red-50 text-red-800 border-red-200";
  }
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDayOnly(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}
