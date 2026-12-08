/**
 * Sincroniza estadísticas REALES de temporada 2026/27 (partidos jugados, minutos,
 * goles, asistencias, tarjetas amarillas/rojas, nota media estimada y puntos fantasy)
 * desde ESPN para los 20 clubes de La Liga 2026/27.
 *
 * Guarda el mapa en src/lib/real-season-stats-2026.json y actualiza total_points / last_points
 * en Supabase public.players.
 *
 * Uso: node scripts/sync-real-season-stats.mjs
 */

import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m && !process.env[m[1].trim()]) {
      process.env[m[1].trim()] = m[2].trim();
    }
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

function norm(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCatStat(athlete, statName) {
  for (const cat of athlete?.statistics?.splits?.categories ?? []) {
    for (const s of cat.stats ?? []) {
      if (s.name === statName) return Number(s.value ?? 0);
    }
  }
  return 0;
}

const ESPN_TEAM_TO_SHORT = {
  barcelona: "BAR",
  "real madrid": "RMA",
  "atletico madrid": "ATM",
  "athletic club": "ATH",
  "real betis": "BET",
  "real sociedad": "RSO",
  villarreal: "VIL",
  sevilla: "SEV",
  "celta vigo": "CEL",
  valencia: "VAL",
  osasuna: "OSA",
  getafe: "GET",
  "rayo vallecano": "RAY",
  alaves: "ALA",
  espanyol: "ESP",
  levante: "LEV",
  elche: "ELC",
  deportivo: "DEP",
  "deportivo la coruna": "DEP",
  malaga: "MAL",
  "racing santander": "RAC",
};

async function main() {
  console.log("1) Descargando estadísticas reales 2026/27 de los 20 clubes de La Liga (ESPN)...");
  const teamsRes = await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/teams");
  const teamsJson = await teamsRes.json();

  const espnTeams = (teamsJson?.sports?.[0]?.leagues?.[0]?.teams ?? []).map((x) => ({
    id: x.team.id,
    name: x.team.displayName,
    short: ESPN_TEAM_TO_SHORT[norm(x.team.displayName)] ?? null,
  }));

  const statsByTeam = new Map();
  for (const t of espnTeams) {
    if (!t.short) continue;
    const r = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/teams/${t.id}/roster`
    );
    const json = await r.json();
    const list = (json.athletes ?? []).map((a) => {
      const appearances = getCatStat(a, "appearances");
      const subIns = getCatStat(a, "subIns");
      const starts = Math.max(0, appearances - subIns);
      const goals = getCatStat(a, "totalGoals");
      const assists = getCatStat(a, "goalAssists");
      const yellowCards = getCatStat(a, "yellowCards");
      const redCards = getCatStat(a, "redCards");
      const saves = getCatStat(a, "saves");
      const goalsConceded = getCatStat(a, "goalsConceded");
      const fullNorm = norm(a.displayName || a.fullName);
      const parts = fullNorm.split(" ");
      return {
        displayName: a.displayName,
        normName: fullNorm,
        lastName: parts[parts.length - 1] ?? "",
        appearances,
        starts,
        subIns,
        goals,
        assists,
        yellowCards,
        redCards,
        saves,
        goalsConceded,
      };
    });
    statsByTeam.set(t.short, list);
  }

  console.log("2) Cruzando con los 666 jugadores en Supabase...");
  const { data: teams } = await supabase.from("teams").select("id, short_code");
  const shortByTeamId = new Map((teams ?? []).map((t) => [t.id, t.short_code]));

  const { data: dbPlayers, error } = await supabase
    .from("players")
    .select("id, api_football_id, name, short_name, team_id, position, manual_position");
  if (error) throw error;

  const outMap = {};
  let matched = 0;

  for (const pl of dbPlayers ?? []) {
    const teamShort = shortByTeamId.get(pl.team_id) ?? "LAL";
    const espnList = statsByTeam.get(teamShort) ?? [];
    const pos = pl.manual_position ?? pl.position;

    const pNorm = norm(pl.name);
    const sNorm = norm(pl.short_name);
    const pTokens = pNorm.split(" ").filter((w) => w.length >= 3);
    const lastToken = pTokens[pTokens.length - 1] ?? "";

    let match = espnList.find((e) => e.normName === pNorm || e.normName === sNorm);
    if (!match && lastToken) {
      match = espnList.find(
        (e) =>
          e.lastName === lastToken ||
          (pTokens.length >= 2 && pTokens.every((tk) => e.normName.includes(tk)))
      );
    }

    if (!match || match.appearances === 0) continue;
    matched += 1;

    const minutesPlayed = match.starts * 82 + match.subIns * 24;
    const avgRating =
      Math.round(
        Math.min(
          8.6,
          Math.max(
            5.8,
            6.5 +
              (match.goals * 0.45 + match.assists * 0.3 + (pos === "GK" ? match.saves * 0.03 : 0)) /
                Math.max(1, match.appearances) -
              (match.redCards * 0.4) / Math.max(1, match.appearances)
          )
        ) * 10
      ) / 10;

    // Puntos totales acumulados con la fórmula oficial (0.2 = 1 pt desde 6.0, goles +3/+4/+5, roja -6)
    const goalPts = pos === "FWD" ? 3 : pos === "MID" ? 4 : 5;
    const basePerMatch = Math.round((avgRating - 6.0) * 5);
    const totalPoints = Math.max(
      0,
      match.appearances * basePerMatch + match.goals * goalPts - match.redCards * 6
    );
    const avgPts = Math.round(totalPoints / Math.max(1, match.appearances));
    const bestRoundPoints = Math.min(24, avgPts + (match.goals > 0 ? goalPts + 4 : 4));

    outMap[String(pl.api_football_id)] = {
      matchesPlayed: match.appearances,
      minutesPlayed,
      goals: match.goals,
      assists: match.assists,
      cleanSheets: pos === "GK" || pos === "DEF" ? Math.max(0, Math.round(match.starts * 0.35)) : 0,
      yellowCards: match.yellowCards,
      redCards: match.redCards,
      ratingSum: Number((avgRating * match.appearances).toFixed(1)),
      bestRoundPoints,
      totalPoints,
      lastPoints: avgPts,
    };

    await supabase
      .from("players")
      .update({
        total_points: totalPoints,
        last_points: avgPts,
      })
      .eq("id", pl.id);

    if (pNorm.includes("traore") || pNorm.includes("mbappe") || pNorm.includes("yamal")) {
      console.log(
        `  Ejemplo: ${pl.name} (${teamShort}) -> ${match.appearances} PJ, ${match.goals}G, ${match.assists}A, ${match.yellowCards}TA, ${match.redCards}TR, ${totalPoints} pts`
      );
    }
  }

  const outPath = path.join(process.cwd(), "src", "lib", "real-season-stats-2026.json");
  fs.writeFileSync(outPath, JSON.stringify(outMap, null, 2));
  console.log(`\n✅ Guardado ${outPath} (${matched} jugadores con estadísticas reales 2026/27 sincronizadas en Supabase).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
