import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT, ".env.local");
const CACHE_PATH = path.join(ROOT, "scripts", "squads-cache.json");
const CATALOG_PATH = path.join(ROOT, "src", "lib", "players-catalog.json");
const MANIFEST_PATH = path.join(ROOT, "src", "lib", "media-manifest.json");
const TEAMS_DIR = path.join(ROOT, "public", "images", "teams");
const PLAYERS_DIR = path.join(ROOT, "public", "images", "players");

const API_BASE = "https://v3.football.api-sports.io";
// Plan gratuito: 10 req/min -> pausa de 6.6s garantiza 0 errores HTTP 429
const DELAY_MS = 6600;
const FORCE = process.argv.includes("--force");
const REFRESH_SQUADS = process.argv.includes("--refresh-squads");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const LA_LIGA_TEAMS = [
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

// Estrellas conocidas para asignarles valores de mercado realistas más altos
const STAR_BOOST = {
  mbappe: 32_000_000,
  yamal: 31_500_000,
  vinicius: 29_500_000,
  raphinha: 28_500_000,
  bellingham: 27_500_000,
  pedri: 26_000_000,
  alvarez: 27_000_000,
  valverde: 23_500_000,
  williams: 22_000_000,
  olmo: 21_000_000,
  baena: 21_500_000,
  sancet: 19_500_000,
  kounde: 17_500_000,
  cubarsi: 16_500_000,
  courtois: 15_000_000,
  oblak: 14_000_000,
  rudiger: 15_500_000,
  griezmann: 20_500_000,
  rodrygo: 21_000_000,
  isco: 18_500_000,
  kubo: 16_500_000,
  oyarzabal: 16_500_000,
  budimir: 16_800_000,
  aspas: 15_800_000,
  sorloth: 16_000_000,
  gavi: 16_500_000,
  camavinga: 16_800_000,
  tchouameni: 16_200_000,
  balde: 14_500_000,
  militao: 14_800_000,
  vivian: 14_000_000,
  simon: 12_800_000,
  remiro: 11_200_000,
  barrios: 15_500_000,
  fermin: 15_200_000,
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
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  } catch {
    // ignore
  }
}

function stripAccents(str) {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function slugify(str) {
  return stripAccents(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function mapPosition(apiPos) {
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

function estimateMarketValue(name, position, tier, age) {
  const lower = stripAccents(name).toLowerCase();
  for (const [key, val] of Object.entries(STAR_BOOST)) {
    if (lower.includes(key)) return val;
  }
  const tierBase = tier === 1 ? 13_500_000 : tier === 2 ? 10_200_000 : tier === 3 ? 7_800_000 : 5_800_000;
  const posMult = position === "FWD" ? 1.15 : position === "MID" ? 1.05 : position === "DEF" ? 0.92 : 0.85;
  const ageMult = age && age >= 19 && age <= 28 ? 1.1 : 0.92;
  const raw = tierBase * posMult * ageMult;
  return Math.max(2_500_000, Math.round(raw / 100_000) * 100_000);
}

async function fileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.size > 200;
  } catch {
    return false;
  }
}

async function downloadImage(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 200) throw new Error("Imagen vacía");
  await fs.writeFile(destPath, buffer);
}

async function apiGet(endpoint, apiKey) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: { "x-apisports-key": apiKey },
    });
    if (res.status === 429) {
      console.log("  ⏳ HTTP 429, esperando 62s para respetar 10 req/min...");
      await sleep(62_000);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.errors && Object.keys(data.errors).length > 0) {
      const errStr = JSON.stringify(data.errors);
      if (errStr.toLowerCase().includes("rate")) {
        console.log("  ⏳ Rate limit API, esperando 62s...");
        await sleep(62_000);
        continue;
      }
      throw new Error(errStr);
    }
    return data.response ?? [];
  }
  throw new Error("Falló tras reintentos");
}

async function main() {
  await loadEnvLocal();
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey || apiKey === "tu_clave_de_api_sports_aqui") {
    console.error("❌ Falta API_FOOTBALL_KEY en .env.local");
    process.exit(1);
  }

  await fs.mkdir(TEAMS_DIR, { recursive: true });
  await fs.mkdir(PLAYERS_DIR, { recursive: true });

  // 1. Cargar o descargar las 18 plantillas actuales de La Liga (con caché local)
  let squadsCache = {};
  if (!REFRESH_SQUADS) {
    try {
      squadsCache = JSON.parse(await fs.readFile(CACHE_PATH, "utf8"));
    } catch {
      squadsCache = {};
    }
  }

  let apiCalls = 0;
  console.log("\n[1/3] Sincronizando plantillas actuales de La Liga (/players/squads)...");
  for (const team of LA_LIGA_TEAMS) {
    if (Array.isArray(squadsCache[team.short]) && squadsCache[team.short].length > 0) {
      console.log(`  • ${team.short} (${team.name}): ${squadsCache[team.short].length} jugadores (caché local)`);
      continue;
    }
    if (apiCalls > 0) await sleep(DELAY_MS);
    try {
      apiCalls += 1;
      const res = await apiGet(`/players/squads?team=${team.id}`, apiKey);
      const list = res[0]?.players ?? [];
      squadsCache[team.short] = list;
      await fs.writeFile(CACHE_PATH, JSON.stringify(squadsCache, null, 2), "utf8");
      console.log(`  ✓ ${team.short} (${team.name}): ${list.length} jugadores descargados`);
    } catch (err) {
      console.warn(`  ✗ ${team.short}: ${err.message}`);
    }
  }

  // 2. Escudos oficiales (directo desde media.api-sports.io, 0 peticiones de API)
  console.log("\n[2/3] Verificando escudos oficiales (media.api-sports.io)...");
  const teamLogos = {};
  for (const team of LA_LIGA_TEAMS) {
    const slug = slugify(team.name);
    const destPath = path.join(TEAMS_DIR, `${slug}.png`);
    const publicPath = `/images/teams/${slug}.png`;
    if (FORCE || !(await fileExists(destPath))) {
      try {
        await downloadImage(`https://media.api-sports.io/football/teams/${team.id}.png`, destPath);
      } catch {
        // mantener si falla
      }
    }
    teamLogos[team.short] = (await fileExists(destPath)) ? publicPath : null;
  }

  // 3. Construir catálogo equilibrado de los 20 clubes de La Liga 26/27 (9 jugadores por club = 180 jugadores)
  const PER_CLUB_TARGET = { GK: 1, DEF: 3, MID: 3, FWD: 2 };
  const selected = [];
  const seenApiIds = new Set();

  for (const team of LA_LIGA_TEAMS) {
    const squad = squadsCache[team.short] ?? [];
    const byPos = { GK: [], DEF: [], MID: [], FWD: [] };

    for (const p of squad) {
      if (!p?.id || !p?.name || !p?.photo || seenApiIds.has(p.id)) continue;
      seenApiIds.add(p.id);
      const pos = mapPosition(p.position);
      const marketValue = estimateMarketValue(p.name, pos, team.tier, p.age);
      const dorsalBonus = p.number && p.number >= 1 && p.number <= 25 ? 2_500_000 : 0;
      byPos[pos].push({
        apiFootballId: p.id,
        name: p.name,
        shortName: makeShortName(p.name),
        teamName: team.name,
        teamShort: team.short,
        position: pos,
        marketValue,
        photoSource: p.photo,
        rankScore: marketValue + dorsalBonus,
      });
    }

    for (const pos of ["GK", "DEF", "MID", "FWD"]) {
      const topForPos = byPos[pos]
        .sort((a, b) => b.rankScore - a.rankScore)
        .slice(0, PER_CLUB_TARGET[pos]);
      selected.push(...topForPos);
    }
  }

  // Ordenar por posición y valor de mercado para el reparto inicial equilibrado
  const posRank = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  selected.sort((a, b) =>
    posRank[a.position] !== posRank[b.position]
      ? posRank[a.position] - posRank[b.position]
      : b.marketValue - a.marketValue
  );

  // Limpiar fotos antiguas si --force para que no queden restos de TheSportsDB
  if (FORCE) {
    const existingFiles = await fs.readdir(PLAYERS_DIR);
    for (const f of existingFiles) {
      if (f.endsWith(".png")) {
        await fs.unlink(path.join(PLAYERS_DIR, f)).catch(() => {});
      }
    }
  }

  console.log(`\n[3/3] Descargando ${selected.length} retratos oficiales de estudio (0 peticiones de API)...`);
  const catalog = [];
  const playerPhotos = {};
  const playerApiIds = {};
  let okPhotos = 0;

  for (let i = 0; i < selected.length; i++) {
    const item = selected[i];
    const id = `p${i + 1}`;
    const slug = `${slugify(item.name)}-${item.apiFootballId}`;
    const destPath = path.join(PLAYERS_DIR, `${slug}.png`);
    const publicPath = `/images/players/${slug}.png`;

    if (FORCE || !(await fileExists(destPath))) {
      try {
        await downloadImage(item.photoSource, destPath);
      } catch (err) {
        console.warn(`  ✗ Error foto ${item.name}: ${err.message}`);
      }
    }

    const hasFile = await fileExists(destPath);
    if (hasFile) okPhotos += 1;

    playerPhotos[id] = hasFile ? publicPath : null;
    playerApiIds[id] = item.apiFootballId;

    // Puntos iniciales realistas proporcionales al valor de mercado
    const basePts = Math.round(11 + (item.marketValue / 32_000_000) * 24 + (i % 5));

    catalog.push({
      id,
      apiFootballId: item.apiFootballId,
      name: item.name,
      shortName: item.shortName,
      teamName: item.teamName,
      teamShort: item.teamShort,
      position: item.position,
      marketValue: item.marketValue,
      totalPoints: basePts,
      status: i % 29 === 0 ? "doubt" : i === 41 ? "injured" : "available",
    });
  }

  await fs.writeFile(CATALOG_PATH, JSON.stringify(catalog, null, 2) + "\n", "utf8");
  await fs.writeFile(
    MANIFEST_PATH,
    JSON.stringify(
      {
        source: "api-football",
        generatedAt: new Date().toISOString(),
        teamLogos,
        playerPhotos,
        playerApiIds,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  console.log(`\n=== Resumen Final ===`);
  console.log(`  - Peticiones a API-Football gastadas: ${apiCalls}`);
  console.log(`  - Escudos oficiales: ${Object.values(teamLogos).filter(Boolean).length}/${LA_LIGA_TEAMS.length}`);
  console.log(`  - Jugadores actuales en catálogo: ${catalog.length} (${okPhotos} retratos oficiales descargados)`);
  console.log(`  - Catálogo guardado en: src/lib/players-catalog.json`);
  console.log(`  - Manifiesto guardado en: src/lib/media-manifest.json`);
}

main().catch((err) => {
  console.error("\n❌ Error en sync-media:", err.message);
  process.exit(1);
});
