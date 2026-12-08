import { NextRequest, NextResponse } from "next/server";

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
  selectedRound: number;
  nextRoundLabel: string;
  selectedRoundLabel: string;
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
  if (standings.length === 0) return 16;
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

function mapEspnStatus(
  state?: string,
  completed?: boolean,
  detail?: string
): { short: string; long: string } {
  if (completed || state === "post") return { short: "FT", long: detail || "Finalizado" };
  if (state === "in") return { short: "LIVE", long: detail || "En juego" };
  return { short: "NS", long: detail || "Programado" };
}

/**
 * Agrupa las fechas del calendario oficial de La Liga en las 38 jornadas exactas,
 * excluyendo días sueltos de partidos aplazados (como un miércoles aislado) para
 * que cada jornada muestre únicamente sus 10 partidos.
 */
function build38RoundWindows(calendarIsoDates: string[], nextRound: number): string[][] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const rawClusters: string[][] = [];

  for (const d of calendarIsoDates) {
    const last = rawClusters[rawClusters.length - 1];
    if (!last) {
      rawClusters.push([d]);
      continue;
    }
    const diffDays =
      (new Date(d).getTime() - new Date(last[last.length - 1]).getTime()) / 86_400_000;
    if (diffDays <= 1.5) {
      last.push(d);
    } else {
      rawClusters.push([d]);
    }
  }

  // Filtrar días aislados de partidos aplazados en el pasado/presente cercano (<= 1 día antes de los clusters futuros sin horario fijo)
  // Las jornadas futuras sin horario definitivo (enero-mayo) tienen 1 sola fecha (domingo) y van después de los clusters multi-día.
  const lastMultiIdx = rawClusters.reduce((acc, c, idx) => (c.length >= 2 ? idx : acc), -1);

  const normalized: string[][] = [];
  for (let i = 0; i < rawClusters.length; i += 1) {
    const c = rawClusters[i];
    // Si es un día suelto incrustado entre jornadas con horario ya fijado, es un partido aplazado (ej. mié 9 dic J8)
    if (c.length === 1 && i < lastMultiIdx) {
      continue;
    }
    // Si dos o tres jornadas se jugaron seguidas sin descanso (ej. agosto/septiembre > 5 días), trocearlas en bloques de 4 días
    if (c.length > 5) {
      const chunkCount = Math.max(2, Math.round(c.length / 4));
      const step = Math.ceil(c.length / chunkCount);
      for (let j = 0; j < c.length; j += step) {
        normalized.push(c.slice(j, j + step));
      }
    } else {
      normalized.push(c);
    }
  }

  // Alinear el índice de `nextRound` con el primer cluster cuya última fecha es >= hoy
  const upcomingClusterIdx = normalized.findIndex((c) => c[c.length - 1] >= todayIso);
  if (upcomingClusterIdx === -1) return normalized;

  const targetIdx = nextRound - 1;
  const shift = upcomingClusterIdx - targetIdx;

  const result: string[][] = Array.from({ length: 38 }, () => []);
  for (let r = 0; r < 38; r += 1) {
    const src = normalized[r + shift];
    if (src) result[r] = src;
  }
  return result;
}

export async function GET(request: NextRequest) {
  const season = 2026;
  const roundParam = request.nextUrl.searchParams.get("round");
  const requestedRound = roundParam ? parseInt(roundParam, 10) : null;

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
    const selectedRound =
      requestedRound && !Number.isNaN(requestedRound)
        ? Math.max(1, Math.min(38, requestedRound))
        : nextRound;

    // 2. Obtener únicamente los partidos de la jornada seleccionada (sin mezclar aplazados)
    const calendarDates: string[] = (baseSbJson?.leagues?.[0]?.calendar ?? []).map((d: string) =>
      d.slice(0, 10)
    );
    const roundWindows = build38RoundWindows(calendarDates, nextRound);
    const targetDates = roundWindows[selectedRound - 1] ?? [];

    const dayResponses = await Promise.all(
      targetDates.map((d) =>
        fetch(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=${d.replace(/-/g, "")}`,
          { next: { revalidate: 1800 } }
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    );

    const eventMap = new Map<string, Record<string, unknown>>();
    for (const dayJson of dayResponses) {
      for (const ev of (dayJson?.events ?? []) as Array<Record<string, unknown>>) {
        if (ev.id) eventMap.set(String(ev.id), ev);
      }
    }

    const rawFixtures: RealFixtureItem[] = [];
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

      rawFixtures.push({
        id: Number(ev.id),
        date: String(ev.date ?? ""),
        statusShort: mappedStatus.short,
        statusLong: mappedStatus.long,
        elapsed:
          mappedStatus.short === "LIVE" && statusObj.displayClock
            ? parseInt(statusObj.displayClock, 10) || null
            : null,
        venue: venueObj.fullName ?? null,
        round: `Jornada ${selectedRound}`,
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

    rawFixtures.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Salvaguarda: un club nunca puede aparecer 2 veces en la misma jornada (máx. 10 partidos)
    const seenTeams = new Set<number>();
    const fixtures: RealFixtureItem[] = [];
    for (const fx of rawFixtures) {
      if (seenTeams.has(fx.home.id) || seenTeams.has(fx.away.id)) continue;
      seenTeams.add(fx.home.id);
      seenTeams.add(fx.away.id);
      fixtures.push(fx);
      if (fixtures.length >= 10) break;
    }

    const nextKickoff =
      fixtures.find((f) => f.statusShort === "NS")?.date ?? fixtures[0]?.date ?? null;

    return NextResponse.json<LaLigaLiveResponse>({
      ok: true,
      season,
      nextRound,
      selectedRound,
      nextRoundLabel: `Jornada ${nextRound}`,
      selectedRoundLabel: `Jornada ${selectedRound}`,
      nextKickoff,
      fixtures,
      standings,
      source: "espn_live",
    });
  } catch {
    return NextResponse.json<LaLigaLiveResponse>({
      ok: false,
      season,
      nextRound: 16,
      selectedRound: requestedRound ?? 16,
      nextRoundLabel: "Jornada 16",
      selectedRoundLabel: `Jornada ${requestedRound ?? 16}`,
      nextKickoff: null,
      fixtures: [],
      standings: [],
      source: "fallback",
    });
  }
}
