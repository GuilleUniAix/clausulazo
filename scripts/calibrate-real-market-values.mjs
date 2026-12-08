/**
 * Calibra los valores de mercado de los 666 jugadores en Supabase PostgreSQL
 * usando estadísticas REALES de La Liga 2026/27 (partidos jugados, titularidades,
 * goles, asistencias, paradas y posición real del club) desde ESPN.
 *
 * - Canteranos / 0 partidos jugados -> 500k€ - 750k€
 * - Suplentes / rotación -> 900k€ - 3.0M€
 * - Titulares habituales -> 3.0M€ - 10.0M€
 * - Estrellas top con goles/asistencias -> 10.5M€ - 24.0M€
 *
 * Uso: node scripts/calibrate-real-market-values.mjs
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

function round100k(val) {
  return Math.max(500_000, Math.round(val / 100_000) * 100_000);
}

// Mapeo de nombres ESPN -> short_code de nuestros 20 equipos en Supabase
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
  console.log("1) Descargando clasificación y plantillas reales 2026/27 de ESPN...");
  const [standingsRes, teamsRes] = await Promise.all([
    fetch("https://site.api.espn.com/apis/v2/sports/soccer/esp.1/standings"),
    fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/teams"),
  ]);
  const standingsJson = await standingsRes.json();
  const teamsJson = await teamsRes.json();

  // Peso de cada club según su clasificación real actual (1º -> 1.45, 20º -> 0.72)
  const clubStrengthByShort = new Map();
  const entries = standingsJson?.children?.[0]?.standings?.entries ?? [];
  entries.forEach((entry, idx) => {
    const key = norm(entry.team?.displayName);
    const short = ESPN_TEAM_TO_SHORT[key];
    if (short) {
      const rank = idx + 1;
      const strength = rank <= 3 ? 1.45 - (rank - 1) * 0.06 : 1.15 - (rank - 4) * 0.026;
      clubStrengthByShort.set(short, Math.max(0.72, strength));
    }
  });

  const espnTeams = (teamsJson?.sports?.[0]?.leagues?.[0]?.teams ?? []).map((x) => ({
    id: x.team.id,
    name: x.team.displayName,
    short: ESPN_TEAM_TO_SHORT[norm(x.team.displayName)] ?? null,
  }));

  // Descargar las 20 plantillas con estadísticas reales de 2026/27
  const statsByTeam = new Map(); // short -> Array<{ normName, lastName, appearances, starts, goals, assists, saves }>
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
      const saves = getCatStat(a, "saves");
      const fullNorm = norm(a.displayName || a.fullName);
      const parts = fullNorm.split(" ");
      return {
        normName: fullNorm,
        lastName: parts[parts.length - 1] ?? "",
        appearances,
        starts,
        goals,
        assists,
        saves,
      };
    });
    statsByTeam.set(t.short, list);
  }

  console.log(`2) Cargando jugadores de Supabase (${statsByTeam.size} clubes ESPN listos)...`);
  const { data: teams } = await supabase.from("teams").select("id, short_code");
  const shortByTeamId = new Map((teams ?? []).map((t) => [t.id, t.short_code]));

  const { data: dbPlayers, error } = await supabase
    .from("players")
    .select("id, name, short_name, team_id, position, manual_position, market_value, manual_market_value, photo_url");

  if (error) throw error;

  let matchedCount = 0;
  let zeroMinCount = 0;
  const topSample = [];

  for (const pl of dbPlayers ?? []) {
    if (pl.manual_market_value !== null) continue; // Respetar overrides manuales

    const teamShort = shortByTeamId.get(pl.team_id) ?? "LAL";
    const clubStrength = clubStrengthByShort.get(teamShort) ?? 0.9;
    const espnList = statsByTeam.get(teamShort) ?? [];
    const pos = pl.manual_position ?? pl.position;

    const pNorm = norm(pl.name);
    const sNorm = norm(pl.short_name);
    const pTokens = pNorm.split(" ").filter((w) => w.length >= 2);
    const firstInitial = pTokens[0]?.[0] ?? "";
    const lastToken = pTokens[pTokens.length - 1] ?? "";

    // Coincidencia ESTRICTA (NUNCA solo por apellido común como García/Díaz/López):
    // 1. Nombre completo o short_name exacto
    // 2. Todos los tokens coinciden (≥2 tokens)
    // 3. Misma inicial del nombre + mismo apellido exacto (y único en el club)
    let match = espnList.find((e) => e.normName === pNorm || e.normName === sNorm);
    if (!match && pTokens.length >= 2) {
      match = espnList.find((e) => pTokens.every((tk) => tk.length >= 3 && e.normName.includes(tk)));
    }
    if (!match && firstInitial && lastToken.length >= 4) {
      const candidates = espnList.filter((e) => {
        const eParts = e.normName.split(" ");
        const eFirst = eParts[0]?.[0] ?? "";
        return e.lastName === lastToken && eFirst === firstInitial;
      });
      if (candidates.length === 1) {
        match = candidates[0];
      }
    }

    // Jugador sin foto oficial = canterano salvo coincidencia exacta con ≥3 titularidades reales
    if (match && !pl.photo_url && match.starts < 3) {
      match = undefined;
    }

    let nextValue = 500_000;

    if (!match || match.appearances === 0) {
      // Canterano o jugador que no ha debutado esta temporada
      nextValue = pl.photo_url ? 650_000 : 500_000;
      zeroMinCount += 1;
    } else {
      matchedCount += 1;
      const { appearances, starts, goals, assists, saves } = match;

      // Base realista por protagonismo real (sobre ~15 jornadas disputadas)
      let base = 700_000;
      base += starts * 420_000; // Titular 14 partidos -> ~6.6M base
      base += (appearances - starts) * 160_000; // Suplente habitual

      // Plus por rendimiento decisivo (goles, asistencias, paradas)
      const goalWeight = pos === "FWD" ? 950_000 : pos === "MID" ? 1_150_000 : 1_300_000;
      base += goals * goalWeight;
      base += assists * 750_000;
      if (pos === "GK") {
        base += saves * 75_000;
      }

      // Escalar por jerarquía real del club (Barça/Madrid/Atleti valen más que zona baja)
      nextValue = round100k(base * clubStrength);
      // Tope máximo realista 24 M€
      nextValue = Math.min(24_000_000, Math.max(600_000, nextValue));
    }

    await supabase
      .from("players")
      .update({
        previous_market_value: nextValue,
        market_value: nextValue,
      })
      .eq("id", pl.id);

    topSample.push({
      name: pl.short_name,
      team: teamShort,
      pos,
      val: nextValue,
      apps: match?.appearances ?? 0,
      goals: match?.goals ?? 0,
      assists: match?.assists ?? 0,
    });
  }

  topSample.sort((a, b) => b.val - a.val);
  console.log(`\n✅ Calibración completada: ${matchedCount} jugadores con minutos reales, ${zeroMinCount} canteranos/sin minutos (500k–650k€).`);
  console.log("\nTop 15 jugadores más valiosos de La Liga 2026/27:");
  for (const p of topSample.slice(0, 15)) {
    console.log(
      `  ${p.team} | ${p.pos} | ${p.name.padEnd(22)} | ${(p.val / 1e6).toFixed(1)} M€ (${p.apps} PJ, ${p.goals}G, ${p.assists}A)`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
