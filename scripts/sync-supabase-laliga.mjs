import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT, ".env.local");
const SQUADS_CACHE_PATH = path.join(ROOT, "scripts", "squads-cache.json");
const COACHES_CATALOG_PATH = path.join(ROOT, "src", "lib", "coaches-catalog.json");

const LA_LIGA_26_27_TEAMS = [
  { id: 541, short: "RMA", name: "Real Madrid", tier: 1 },
  { id: 529, short: "BAR", name: "FC Barcelona", tier: 1 },
  { id: 530, short: "ATM", name: "Atlético Madrid", tier: 1 },
  { id: 531, short: "ATH", name: "Athletic Club", tier: 2 },
  { id: 533, short: "VIL", name: "Villarreal CF", tier: 2 },
  { id: 543, short: "BET", name: "Real Betis", tier: 2 },
  { id: 548, short: "RSO", name: "Real Sociedad", tier: 2 },
  { id: 536, short: "SEV", name: "Sevilla FC", tier: 3 },
  { id: 538, short: "CEL", name: "RC Celta", tier: 3 },
  { id: 532, short: "VAL", name: "Valencia CF", tier: 3 },
  { id: 727, short: "OSA", name: "CA Osasuna", tier: 3 },
  { id: 728, short: "RAY", name: "Rayo Vallecano", tier: 3 },
  { id: 546, short: "GET", name: "Getafe CF", tier: 3 },
  { id: 542, short: "ALA", name: "Deportivo Alavés", tier: 3 },
  { id: 540, short: "ESP", name: "RCD Espanyol", tier: 3 },
  { id: 539, short: "LEV", name: "Levante UD", tier: 4 },
  { id: 797, short: "ELC", name: "Elche CF", tier: 4 },
  { id: 544, short: "DEP", name: "Deportivo de La Coruña", tier: 4 },
  { id: 535, short: "MAL", name: "Málaga CF", tier: 4 },
  { id: 4665, short: "RAC", name: "Racing de Santander", tier: 4 },
];

const POSITION_FIXES = {
  "F. Valverde": "MID",
  "Lamine Yamal": "FWD",
  "Vinícius Júnior": "FWD",
  "Lee Kang-In": "MID",
  "T. Buchanan": "MID",
};

async function loadEnvLocal() {
  try {
    const content = await fs.readFile(ENV_LOCAL_PATH, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    // ignore
  }
}

function mapPosition(name, apiPos) {
  if (POSITION_FIXES[name]) return POSITION_FIXES[name];
  const p = String(apiPos ?? "").toLowerCase();
  if (p.includes("goal")) return "GK";
  if (p.includes("def")) return "DEF";
  if (p.includes("mid")) return "MID";
  return "FWD";
}

function makeShortName(name) {
  const clean = String(name ?? "").trim();
  if (clean.length <= 14) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    const candidate = `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
    return candidate.length <= 16 ? candidate : parts[parts.length - 1];
  }
  return clean;
}

function estimateBaseValue(pos, tier, number) {
  const base = tier === 1 ? 12_000_000 : tier === 2 ? 8_500_000 : tier === 3 ? 6_000_000 : 4_000_000;
  const posMult = pos === "FWD" ? 1.15 : pos === "MID" ? 1.05 : pos === "DEF" ? 0.92 : 0.85;
  const dorsalMult = number && number >= 1 && number <= 25 ? 1.1 : 0.65;
  return Math.max(500_000, Math.round((base * posMult * dorsalMult) / 100_000) * 100_000);
}

async function main() {
  await loadEnvLocal();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || supabaseUrl.includes("tu-proyecto")) {
    console.error("\n❌ Faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local");
    console.error("   1. Crea tu proyecto gratuito en https://supabase.com");
    console.error("   2. Ejecuta supabase/migrations/0001_initial_schema.sql en el SQL Editor");
    console.error("   3. Copia URL, ANON_KEY y SERVICE_ROLE_KEY en .env.local");
    console.error("   4. Ejecuta: npm.cmd run sync-supabase\n");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log("\n=== Clausulazo Fase 1 — Sincronización de La Liga 26/27 a Supabase ===");

  // 1. Upsert 20 equipos
  const teamRows = LA_LIGA_26_27_TEAMS.map((t) => ({
    api_football_id: t.id,
    name: t.name,
    short_code: t.short,
    logo_url: `https://media.api-sports.io/football/teams/${t.id}.png`,
    tier: t.tier,
  }));

  const { data: savedTeams, error: teamsErr } = await supabase
    .from("teams")
    .upsert(teamRows, { onConflict: "api_football_id" })
    .select("id, api_football_id, short_code");

  if (teamsErr) throw new Error(`Error insertando equipos: ${teamsErr.message}`);
  const dbTeamIdByShort = new Map(savedTeams.map((t) => [t.short_code, t.id]));
  console.log(`  ✓ ${savedTeams.length}/20 equipos sincronizados en public.teams`);

  // 2. Upsert TODAS las plantillas completas (~670 jugadores) desde squads-cache.json
  const squadsCache = JSON.parse(await fs.readFile(SQUADS_CACHE_PATH, "utf8"));
  const playerRows = [];
  const seenApiIds = new Set();

  for (const team of LA_LIGA_26_27_TEAMS) {
    const dbTeamId = dbTeamIdByShort.get(team.short);
    const squad = squadsCache[team.short] ?? [];
    for (const p of squad) {
      if (!p?.id || !p?.name || seenApiIds.has(p.id)) continue;
      seenApiIds.add(p.id);
      const pos = mapPosition(p.name, p.position);
      const val = estimateBaseValue(pos, team.tier, p.number);
      playerRows.push({
        api_football_id: p.id,
        team_id: dbTeamId ?? null,
        name: p.name,
        short_name: makeShortName(p.name),
        position: pos,
        market_value: val,
        previous_market_value: val,
        photo_url: p.photo || `https://media.api-sports.io/football/players/${p.id}.png`,
        status: "available",
      });
    }
  }

  // Insertar en lotes de 150 (sin tocar manual_position ni manual_market_value)
  let totalPlayers = 0;
  for (let i = 0; i < playerRows.length; i += 150) {
    const batch = playerRows.slice(i, i + 150);
    const { error: pErr } = await supabase
      .from("players")
      .upsert(batch, { onConflict: "api_football_id" });
    if (pErr) throw new Error(`Error insertando jugadores (lote ${i}): ${pErr.message}`);
    totalPlayers += batch.length;
  }
  console.log(`  ✓ ${totalPlayers} jugadores reales (20 plantillas completas) sincronizados en public.players`);

  // 3. Upsert 20 entrenadores actuales con sus fotos oficiales
  const coachesCatalog = JSON.parse(await fs.readFile(COACHES_CATALOG_PATH, "utf8"));
  const coachRows = coachesCatalog.map((c) => ({
    api_football_id: c.apiFootballId,
    team_id: dbTeamIdByShort.get(c.teamShort) ?? null,
    name: c.name,
    market_value: c.marketValue,
    photo_url: `https://media.api-sports.io/football/coachs/${c.apiFootballId}.png`,
  }));

  const { error: cErr } = await supabase
    .from("coaches")
    .upsert(coachRows, { onConflict: "api_football_id" });
  if (cErr) throw new Error(`Error insertando entrenadores: ${cErr.message}`);
  console.log(`  ✓ ${coachRows.length}/20 entrenadores reales sincronizados en public.coaches`);

  console.log("\n✅ Sincronización a Supabase completada (0 peticiones de API-Football gastadas).\n");
}

main().catch((err) => {
  console.error("\n❌ Error en sync-supabase:", err.message);
  process.exit(1);
});
