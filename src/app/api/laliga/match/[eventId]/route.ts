import { NextResponse } from "next/server";
import { calculateMatchdayPoints } from "@/lib/rules";
import { Position } from "@/lib/types";

export const revalidate = 3600;

export interface MatchPlayerBreakdown {
  id: string;
  name: string;
  shortName: string;
  jersey: string;
  position: Position;
  starter: boolean;
  rating: number;
  goals: number;
  assists: number;
  yellowCard: boolean;
  doubleYellowCard: boolean;
  redCard: boolean;
  saves: number;
  points: number;
}

export interface MatchTeamBreakdown {
  teamName: string;
  teamLogo: string;
  score: number | null;
  players: MatchPlayerBreakdown[];
}

export interface MatchSummaryResponse {
  ok: boolean;
  eventId: string;
  venue: string | null;
  statusDetail: string;
  home: MatchTeamBreakdown | null;
  away: MatchTeamBreakdown | null;
}

function mapPosition(abbr?: string, name?: string): Position {
  const a = (abbr ?? "").toUpperCase();
  const n = (name ?? "").toLowerCase();
  if (a === "G" || a === "GK" || n.includes("goal")) return "GK";
  if (
    a === "D" ||
    a.endsWith("B") ||
    a === "CD" ||
    a === "SW" ||
    n.includes("defend") ||
    n.includes("back")
  ) {
    return "DEF";
  }
  if (a.includes("F") || a === "ST" || a === "CF" || a === "LW" || a === "RW" || n.includes("forward") || n.includes("striker")) {
    return "FWD";
  }
  return "MID";
}

function statVal(
  stats: Array<{ name?: string; value?: number }> | undefined,
  name: string
): number {
  const found = (stats ?? []).find((s) => s.name === name);
  return Number(found?.value ?? 0);
}

/**
 * Calcula una nota estilo Sofascore (4.0–9.8) a partir de las estadísticas reales del partido.
 */
function computeEstimatedRating(params: {
  position: Position;
  starter: boolean;
  goals: number;
  assists: number;
  shotsOnTarget: number;
  saves: number;
  goalsConceded: number;
  teamConceded: number;
  teamWon: boolean;
  foulsCommitted: number;
  foulsSuffered: number;
  yellowCard: boolean;
  doubleYellowCard: boolean;
  redCard: boolean;
  ownGoal: boolean;
}): number {
  let r = params.starter ? 6.5 : 6.3;

  r += params.goals * 0.7;
  r += params.assists * 0.5;
  r += Math.min(3, params.shotsOnTarget) * 0.15;

  if (params.position === "GK") {
    r += Math.min(8, params.saves) * 0.22;
    if (params.teamConceded === 0 && params.starter) r += 0.4;
    r -= params.goalsConceded * 0.25;
  } else if (params.position === "DEF") {
    if (params.teamConceded === 0 && params.starter) r += 0.35;
    r -= Math.min(4, params.teamConceded) * 0.18;
  }

  if (params.teamWon) r += 0.2;
  r += Math.min(5, params.foulsSuffered) * 0.06;
  r -= Math.min(5, params.foulsCommitted) * 0.08;

  if (params.yellowCard) r -= 0.2;
  if (params.doubleYellowCard) r -= 0.7;
  if (params.redCard) r -= 1.0;
  if (params.ownGoal) r -= 0.6;

  return Math.round(Math.max(4.4, Math.min(9.8, r)) * 10) / 10;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ eventId: string }> }
) {
  const { eventId } = await context.params;
  if (!eventId || !/^\d+$/.test(eventId)) {
    return NextResponse.json<MatchSummaryResponse>(
      { ok: false, eventId: eventId ?? "", venue: null, statusDetail: "", home: null, away: null },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/summary?event=${eventId}`,
      { next: { revalidate: 3600 } }
    );
    if (!res.ok) throw new Error("ESPN summary error");
    const sum = await res.json();

    const headerComp = sum?.header?.competitions?.[0];
    const competitors = (headerComp?.competitors ?? []) as Array<{
      homeAway: "home" | "away";
      score?: string;
      winner?: boolean;
      team?: { id?: string; displayName?: string; logos?: Array<{ href: string }> };
    }>;

    const homeComp = competitors.find((c) => c.homeAway === "home");
    const awayComp = competitors.find((c) => c.homeAway === "away");
    const homeScore = homeComp?.score !== undefined ? Number(homeComp.score) : null;
    const awayScore = awayComp?.score !== undefined ? Number(awayComp.score) : null;

    const rosters = (sum?.rosters ?? []) as Array<{
      homeAway?: "home" | "away";
      team?: { id?: string; displayName?: string; logo?: string };
      roster?: Array<{
        active?: boolean;
        starter?: boolean;
        subbedIn?: boolean;
        jersey?: string;
        position?: { abbreviation?: string; name?: string };
        athlete?: { id?: string; displayName?: string; shortName?: string };
        stats?: Array<{ name?: string; value?: number }>;
      }>;
    }>;

    const buildTeam = (side: "home" | "away"): MatchTeamBreakdown | null => {
      const comp = side === "home" ? homeComp : awayComp;
      const oppScore = side === "home" ? (awayScore ?? 0) : (homeScore ?? 0);
      const myScore = side === "home" ? homeScore : awayScore;
      const teamWon =
        myScore !== null &&
        (side === "home" ? myScore > (awayScore ?? 0) : myScore > (homeScore ?? 0));

      const rosterBlock =
        rosters.find((r) => r.homeAway === side) ??
        rosters.find((r) => r.team?.id && r.team.id === comp?.team?.id) ??
        rosters[side === "home" ? 0 : 1];

      const players: MatchPlayerBreakdown[] = [];

      for (const entry of rosterBlock?.roster ?? []) {
        const appearances = statVal(entry.stats, "appearances");
        const played = Boolean(entry.starter || entry.subbedIn || appearances > 0);
        if (!played) continue;

        const pos = mapPosition(entry.position?.abbreviation, entry.position?.name);
        const goals = statVal(entry.stats, "totalGoals");
        const assists = statVal(entry.stats, "goalAssists");
        const yellowCount = statVal(entry.stats, "yellowCards");
        const redCount = statVal(entry.stats, "redCards");
        const doubleYellowCard = yellowCount >= 2;
        const yellowCard = yellowCount === 1;
        const redCard = !doubleYellowCard && redCount > 0;
        const saves = statVal(entry.stats, "saves");
        const goalsConceded = statVal(entry.stats, "goalsConceded");
        const shotsOnTarget = statVal(entry.stats, "shotsOnTarget");
        const foulsCommitted = statVal(entry.stats, "foulsCommitted");
        const foulsSuffered = statVal(entry.stats, "foulsSuffered");
        const ownGoal = statVal(entry.stats, "ownGoals") > 0;

        const rating = computeEstimatedRating({
          position: pos,
          starter: Boolean(entry.starter),
          goals,
          assists,
          shotsOnTarget,
          saves,
          goalsConceded,
          teamConceded: oppScore,
          teamWon,
          foulsCommitted,
          foulsSuffered,
          yellowCard,
          doubleYellowCard,
          redCard,
          ownGoal,
        });

        const points = calculateMatchdayPoints(pos, {
          minutesPlayed: entry.starter ? 85 : 25,
          rating,
          goals,
          assists,
          cleanSheet: oppScore === 0 && Boolean(entry.starter),
          yellowCard,
          doubleYellowCard,
          redCard,
          ownGoal,
          teamWonRealMatch: teamWon,
        });

        players.push({
          id: String(entry.athlete?.id ?? Math.random()),
          name: entry.athlete?.displayName ?? "Jugador",
          shortName: entry.athlete?.shortName ?? entry.athlete?.displayName ?? "Jugador",
          jersey: entry.jersey ?? "",
          position: pos,
          starter: Boolean(entry.starter),
          rating,
          goals,
          assists,
          yellowCard,
          doubleYellowCard,
          redCard,
          saves,
          points,
        });
      }

      // Ordenar: titulares primero (por posición POR->DEF->MED->DEL), luego suplentes
      const posOrder: Record<Position, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
      players.sort((a, b) => {
        if (a.starter !== b.starter) return a.starter ? -1 : 1;
        return posOrder[a.position] - posOrder[b.position];
      });

      return {
        teamName: comp?.team?.displayName ?? rosterBlock?.team?.displayName ?? "Equipo",
        teamLogo: comp?.team?.logos?.[0]?.href ?? rosterBlock?.team?.logo ?? "",
        score: myScore,
        players,
      };
    };

    return NextResponse.json<MatchSummaryResponse>({
      ok: true,
      eventId,
      venue: sum?.gameInfo?.venue?.fullName ?? null,
      statusDetail: headerComp?.status?.type?.shortDetail ?? "Final",
      home: buildTeam("home"),
      away: buildTeam("away"),
    });
  } catch {
    return NextResponse.json<MatchSummaryResponse>(
      { ok: false, eventId, venue: null, statusDetail: "", home: null, away: null },
      { status: 500 }
    );
  }
}
