import { NextResponse } from "next/server";

export const revalidate = 1800; // Cachear 30 minutos en servidor (0 llamadas a API-Football)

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
  source: "espn_live" | "fallback";
}

function getStat(
  stats: Array<{ name?: string; value?: number; displayValue?: string }>,
  name: string
): number {
  const found = stats.find((s) => s.name === name);
  return Number(found?.value ?? 0);
}

function computeNextRoundFromStandings(standings: RealStandingItem[]): number {
  if (standings.length === 0) return 1;
  // Moda/mediana de partidos jugados entre los 20 equipos + 1
  const counts = new Map<number, number>();
  for (const s of standings) {
    counts.set(s.played, (counts.get(s.played) ?? 0) + 1);
  }
  let modePlayed = standings[0].played;
  let maxFreq = 0;
  for (const [pj, freq] of counts.entries()) {
    if (freq > maxFreq || (freq === maxFreq && pj < modePlayed)) {
      maxFreq = freq;
      modePlayed = pj;
    }
  }
  return Math.max(1, Math.min(38, modePlayed + 1));
}

function mapEspnStatus(state?: string, completed?: boolean, detail?: string): {
  short: string;
  long: string;
} {
  if (completed || state === "post") return { short: "FT", long: detail || "Finalizado" };
  if (state === "in") return { short: "LIVE", long: detail || "En juego" };
  return { short: "NS", long: detail || "Programado" };
}

export async function GET() {
  const season = 2026;

  try {
    const [standingsRes, baseScoreboardRes] = await Promise.all([
      fetch("https://site.api.espn.com/apis/v2/sports/soccer/esp.1/standings", {
        next: { revalidate: 1800 },
      }),
      fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard", {
        next: { revalidate: 1800 },
      }),
    ]);

    const standingsJson = await standingsRes.json();
    const baseSbJson = await baseScoreboardRes.json();

    // 1. Clasificación real de La Liga 2026/27
    const rawEntries = (standingsJson?.children?.[0]?.standings?.entries ?? []) as Array<{
      team: {
        id: string;
        displayName: string;
        logos?: Array<{ href: string }>;
      };
      note?: { description?: string };
      stats: Array<{ name?: string; value?: number; displayValue?: string }>;
    }>;

    const standings: RealStandingItem[] = rawEntries
      .map((entry, idx) => {
        const stats = entry.stats ?? [];
        const rank = getStat(stats, "rank") || idx + 1;
        return {
          rank,
          teamId: Number(entry.team?.id ?? idx + 1),
          teamName: entry.team?.displayName ?? "Club",
          teamLogo: entry.team?.logos?.[0]?.href ?? "",
          points: getStat(stats, "points"),
          played: getStat(stats, "gamesPlayed"),
          win: getStat(stats, "wins"),
          draw: getStat(stats, "ties"),
          lose: getStat(stats, "losses"),
          goalsFor: getStat(stats, "pointsFor"),
          goalsAgainst: getStat(stats, "pointsAgainst"),
          goalsDiff: getStat(stats, "pointDifferential"),
          form: "",
          description: entry.note?.description ?? null,
        };
      })
      .sort((a, b) => a.rank - b.rank);

    const nextRound = computeNextRoundFromStandings(standings);

    // 2. Próximos partidos reales (consultar las próximas 5 fechas del calendario oficial)
    const todayIso = new Date().toISOString().slice(0, 10);
    const calendarDates: string[] = (baseSbJson?.leagues?.[0]?.calendar ?? [])
      .map((d: string) => d.slice(0, 10))
      .filter((d: string) => d >= todayIso)
      .slice(0, 5);

    const dayResponses = await Promise.all(
      calendarDates.map((d) =>
        fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=${d.replace(/-/g, "")}`,
          { next: { revalidate: 1800 } }
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );

    const eventMap = new Map<string, Record<string, unknown>>();
    for (const ev of (baseSbJson?.events ?? []) as Array<Record<string, unknown>>) {
      if (ev.id) eventMap.set(String(ev.id), ev);
    }
    for (const dayJson of dayResponses) {
      for (const ev of (dayJson?.events ?? []) as Array<Record<string, unknown>>) {
        if (ev.id) eventMap.set(String(ev.id), ev);
      }
    }

    const fixtures: RealFixtureItem[] = [];
    for (const ev of eventMap.values()) {
      const comp = Array.isArray(ev.competitions)
        ? (ev.competitions[0] as Record<string, unknown>)
        : null;
      if (!comp) continue;
      const competitors = (comp.competitors ?? []) as Array<{
        homeAway: "home" | "away";
        score?: string;
        team?: { id?: string; displayName?: string; logo?: string };
      }>;
      const home = competitors.find((c) => c.homeAway === "home");
      const away = competitors.find((c) => c.homeAway === "away");
      if (!home || !away) continue;

      const statusObj = (ev.status ?? {}) as {
        clock?: number;
        displayClock?: string;
        type?: { state?: string; completed?: boolean; shortDetail?: string };
      };
      const mappedStatus = mapEspnStatus(
        statusObj.type?.state,
        statusObj.type?.completed,
        statusObj.type?.shortDetail
      );
      const showScore = mappedStatus.short !== "NS";
      const venueObj = (comp.venue ?? {}) as { fullName?: string };

      fixtures.push({
        id: Number(ev.id),
        date: String(ev.date ?? ""),
        statusShort: mappedStatus.short,
        statusLong: mappedStatus.long,
        elapsed:
          mappedStatus.short === "LIVE" && statusObj.displayClock
            ? parseInt(statusObj.displayClock, 10) || null
            : null,
        venue: venueObj.fullName ?? null,
        round: `Jornada ${nextRound}`,
        home: {
          id: Number(home.team?.id ?? 0),
          name: home.team?.displayName ?? "Local",
          logo: home.team?.logo ?? "",
          goals: showScore && home.score !== undefined ? Number(home.score) : null,
        },
        away: {
          id: Number(away.team?.id ?? 0),
          name: away.team?.displayName ?? "Visitante",
          logo: away.team?.logo ?? "",
          goals: showScore && away.score !== undefined ? Number(away.score) : null,
        },
      });
    }

    fixtures.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const upcomingFixtures = fixtures.slice(0, 11);
    const nextKickoff =
      upcomingFixtures.find((f) => f.statusShort === "NS")?.date ??
      upcomingFixtures[0]?.date ??
      null;

    return NextResponse.json<LaLigaLiveResponse>({
      ok: true,
      season,
      nextRound,
      nextRoundLabel: `Jornada ${nextRound}`,
      nextKickoff,
      fixtures: upcomingFixtures,
      standings,
      source: "espn_live",
    });
  } catch {
    return NextResponse.json<LaLigaLiveResponse>({
      ok: false,
      season,
      nextRound: 16,
      nextRoundLabel: "Jornada 16",
      nextKickoff: null,
      fixtures: [],
      standings: [],
      source: "fallback",
    });
  }
}
