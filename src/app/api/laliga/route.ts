import { NextResponse } from "next/server";

export const revalidate = 3600; // Cachear 1 hora en servidor (ahorra llamadas a API-Football)

export interface RealFixtureItem {
  id: number;
  date: string;
  statusShort: string;
  statusLong: string;
  elapsed: number | null;
  venue: string | null;
  round: string;
  home: { id: number; name: string; logo: string; goals: number | null };
  away: { id: number; name: string; logo: string; goals: number | null };
}

export interface RealStandingItem {
  rank: number;
  teamId: number;
  teamName: string;
  teamLogo: string;
  points: number;
  played: number;
  win: number;
  draw: number;
  lose: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
  form: string;
  description: string | null;
}

export interface LaLigaLiveResponse {
  ok: boolean;
  season: number;
  nextRound: number;
  nextRoundLabel: string;
  nextKickoff: string | null;
  fixtures: RealFixtureItem[];
  standings: RealStandingItem[];
  source: "api_football" | "fallback";
}

function parseRoundNumber(roundStr: string | undefined): number {
  if (!roundStr) return 1;
  const match = roundStr.match(/(\d+)\s*$/);
  return match ? Math.max(1, Math.min(38, parseInt(match[1], 10))) : 1;
}

export async function GET() {
  const apiKey = process.env.API_FOOTBALL_KEY;
  const season = 2026;

  if (!apiKey) {
    return NextResponse.json<LaLigaLiveResponse>({
      ok: false,
      season,
      nextRound: 1,
      nextRoundLabel: "Jornada 1",
      nextKickoff: null,
      fixtures: [],
      standings: [],
      source: "fallback",
    });
  }

  const headers = { "x-apisports-key": apiKey };

  try {
    // 1. Detectar la jornada actual/siguiente y cargar la clasificación real en paralelo
    const [roundRes, standingsRes] = await Promise.all([
      fetch(
        `https://v3.football.api-sports.io/fixtures/rounds?league=140&season=${season}&current=true`,
        { headers, next: { revalidate: 3600 } }
      ),
      fetch(
        `https://v3.football.api-sports.io/standings?league=140&season=${season}`,
        { headers, next: { revalidate: 3600 } }
      ),
    ]);

    const roundJson = await roundRes.json();
    const standingsJson = await standingsRes.json();

    const currentRoundStr: string | undefined = roundJson?.response?.[0];
    let detectedRoundStr = currentRoundStr;
    let fixturesRaw: Array<{
      fixture: {
        id: number;
        date: string;
        status: { short: string; long: string; elapsed: number | null };
        venue?: { name?: string | null };
      };
      league: { round: string };
      teams: {
        home: { id: number; name: string; logo: string };
        away: { id: number; name: string; logo: string };
      };
      goals: { home: number | null; away: number | null };
    }> = [];

    // 2. Traer los 10 partidos de la jornada actual (o si ya acabaron todos, avanzar a la siguiente)
    if (detectedRoundStr) {
      const fxRes = await fetch(
        `https://v3.football.api-sports.io/fixtures?league=140&season=${season}&round=${encodeURIComponent(detectedRoundStr)}`,
        { headers, next: { revalidate: 1800 } }
      );
      const fxJson = await fxRes.json();
      fixturesRaw = fxJson?.response ?? [];

      const allFinished =
        fixturesRaw.length > 0 &&
        fixturesRaw.every((f) => ["FT", "AET", "PEN"].includes(f.fixture.status.short));

      if (allFinished) {
        const nextNum = Math.min(38, parseRoundNumber(detectedRoundStr) + 1);
        const nextRoundStr = `Regular Season - ${nextNum}`;
        const nextFxRes = await fetch(
          `https://v3.football.api-sports.io/fixtures?league=140&season=${season}&round=${encodeURIComponent(nextRoundStr)}`,
          { headers, next: { revalidate: 1800 } }
        );
        const nextFxJson = await nextFxRes.json();
        if (Array.isArray(nextFxJson?.response) && nextFxJson.response.length > 0) {
          detectedRoundStr = nextRoundStr;
          fixturesRaw = nextFxJson.response;
        }
      }
    } else {
      // Fallback: pedir los próximos 10 partidos programados
      const nextRes = await fetch(
        `https://v3.football.api-sports.io/fixtures?league=140&season=${season}&next=10`,
        { headers, next: { revalidate: 1800 } }
      );
      const nextJson = await nextRes.json();
      fixturesRaw = nextJson?.response ?? [];
      detectedRoundStr = fixturesRaw[0]?.league?.round;
    }

    const nextRound = parseRoundNumber(detectedRoundStr);
    const fixtures: RealFixtureItem[] = fixturesRaw
      .map((f) => ({
        id: f.fixture.id,
        date: f.fixture.date,
        statusShort: f.fixture.status.short,
        statusLong: f.fixture.status.long,
        elapsed: f.fixture.status.elapsed,
        venue: f.fixture.venue?.name ?? null,
        round: f.league.round,
        home: {
          id: f.teams.home.id,
          name: f.teams.home.name,
          logo: f.teams.home.logo,
          goals: f.goals.home,
        },
        away: {
          id: f.teams.away.id,
          name: f.teams.away.name,
          logo: f.teams.away.logo,
          goals: f.goals.away,
        },
      }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const rawTable = standingsJson?.response?.[0]?.league?.standings?.[0] ?? [];
    const standings: RealStandingItem[] = (rawTable as Array<Record<string, unknown>>).map(
      (row) => {
        const team = (row.team ?? {}) as { id?: number; name?: string; logo?: string };
        const all = (row.all ?? {}) as {
          played?: number;
          win?: number;
          draw?: number;
          lose?: number;
          goals?: { for?: number; against?: number };
        };
        return {
          rank: Number(row.rank ?? 0),
          teamId: Number(team.id ?? 0),
          teamName: String(team.name ?? ""),
          teamLogo: String(team.logo ?? ""),
          points: Number(row.points ?? 0),
          played: Number(all.played ?? 0),
          win: Number(all.win ?? 0),
          draw: Number(all.draw ?? 0),
          lose: Number(all.lose ?? 0),
          goalsFor: Number(all.goals?.for ?? 0),
          goalsAgainst: Number(all.goals?.against ?? 0),
          goalsDiff: Number(row.goalsDiff ?? 0),
          form: String(row.form ?? ""),
          description: row.description ? String(row.description) : null,
        };
      }
    );

    const upcoming = fixtures.find((f) => f.statusShort === "NS" || f.statusShort === "TBD");

    return NextResponse.json<LaLigaLiveResponse>({
      ok: true,
      season,
      nextRound,
      nextRoundLabel: `Jornada ${nextRound}`,
      nextKickoff: upcoming?.date ?? fixtures[0]?.date ?? null,
      fixtures,
      standings,
      source: "api_football",
    });
  } catch {
    return NextResponse.json<LaLigaLiveResponse>({
      ok: false,
      season,
      nextRound: 1,
      nextRoundLabel: "Jornada 1",
      nextKickoff: null,
      fixtures: [],
      standings: [],
      source: "fallback",
    });
  }
}
