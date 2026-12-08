import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT, ".env.local");
const COACHES_DIR = path.join(ROOT, "public", "images", "coaches");
const CATALOG_PATH = path.join(ROOT, "src", "lib", "coaches-catalog.json");
const MANIFEST_PATH = path.join(ROOT, "src", "lib", "media-manifest.json");

const API_BASE = "https://v3.football.api-sports.io";
const DELAY_MS = 6600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LA_LIGA_26_27_TEAMS = [
  { id: 541, short: "RMA", name: "Real Madrid", value: 8_500_000 },
  { id: 529, short: "BAR", name: "FC Barcelona", value: 8_400_000 },
  { id: 530, short: "ATM", name: "Atlético Madrid", value: 7_800_000 },
  { id: 531, short: "ATH", name: "Athletic Club", value: 6_900_000 },
  { id: 533, short: "VIL", name: "Villarreal CF", value: 6_500_000 },
  { id: 543, short: "BET", name: "Real Betis", value: 6_200_000 },
  { id: 548, short: "RSO", name: "Real Sociedad", value: 5_900_000 },
  { id: 536, short: "SEV", name: "Sevilla FC", value: 5_200_000 },
  { id: 538, short: "CEL", name: "RC Celta", value: 5_100_000 },
  { id: 532, short: "VAL", name: "Valencia CF", value: 5_000_000 },
  { id: 727, short: "OSA", name: "CA Osasuna", value: 4_800_000 },
  { id: 728, short: "RAY", name: "Rayo Vallecano", value: 4_900_000 },
  { id: 546, short: "GET", name: "Getafe CF", value: 4_700_000 },
  { id: 542, short: "ALA", name: "Deportivo Alavés", value: 4_400_000 },
  { id: 540, short: "ESP", name: "RCD Espanyol", value: 4_500_000 },
  { id: 539, short: "LEV", name: "Levante UD", value: 4_200_000 },
  { id: 797, short: "ELC", name: "Elche CF", value: 4_100_000 },
  { id: 544, short: "DEP", name: "Deportivo de La Coruña", value: 4_000_000 },
  { id: 535, short: "MAL", name: "Málaga CF", value: 3_900_000 },
  { id: 4665, short: "RAC", name: "Racing de Santander", value: 4_100_000 },
];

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

function slugify(str) {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function apiGet(endpoint, apiKey) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: { "x-apisports-key": apiKey },
    });
    if (res.status === 429) {
      console.log("  ⏳ HTTP 429, esperando 62s...");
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
  return [];
}

async function downloadImage(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200) throw new Error("Imagen vacía");
  await fs.writeFile(destPath, buf);
}

function pickCurrentCoach(list, teamId) {
  if (!Array.isArray(list) || list.length === 0) return null;

  // 1. Entrenador con contrato activo (career.end === null) en este equipo
  const activeForTeam = list
    .map((c) => {
      const activeEntry = (c.career ?? []).find(
        (car) => car.team?.id === teamId && !car.end
      );
      return activeEntry ? { coach: c, start: activeEntry.start ?? "1970-01-01" } : null;
    })
    .filter(Boolean)
    .sort((a, b) => String(b.start).localeCompare(String(a.start)));

  if (activeForTeam.length > 0) return activeForTeam[0].coach;

  // 2. Fallback: el que tenga el start más reciente en este equipo
  const latestForTeam = list
    .map((c) => {
      const entries = (c.career ?? [])
        .filter((car) => car.team?.id === teamId)
        .sort((a, b) => String(b.start ?? "").localeCompare(String(a.start ?? "")));
      return entries[0] ? { coach: c, start: entries[0].start ?? "1970-01-01" } : null;
    })
    .filter(Boolean)
    .sort((a, b) => String(b.start).localeCompare(String(a.start)));

  return latestForTeam[0]?.coach ?? list[0];
}

async function main() {
  await loadEnvLocal();
  const apiKey = process.env.API_FOOTBALL_KEY;
  if (!apiKey) {
    console.error("❌ Falta API_FOOTBALL_KEY en .env.local");
    process.exit(1);
  }

  await fs.mkdir(COACHES_DIR, { recursive: true });

  let teamLogos = {};
  try {
    const manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, "utf8"));
    teamLogos = manifest.teamLogos ?? {};
  } catch {
    // ignore
  }

  console.log("\n=== Sincronizando 20 Entrenadores Actuales de La Liga 26/27 (/coachs) ===");
  const catalog = [];
  let downloaded = 0;

  for (let i = 0; i < LA_LIGA_26_27_TEAMS.length; i++) {
    const team = LA_LIGA_26_27_TEAMS[i];
    if (i > 0) await sleep(DELAY_MS);

    try {
      const list = await apiGet(`/coachs?team=${team.id}`, apiKey);
      const current = pickCurrentCoach(list, team.id);
      if (!current) {
        console.warn(`  ! ${team.short}: sin entrenador en API`);
        continue;
      }

      const displayName =
        current.firstname && current.lastname
          ? `${current.firstname} ${current.lastname}`.trim()
          : current.name;
      const slug = `${slugify(displayName)}-${current.id}`;
      const destPath = path.join(COACHES_DIR, `${slug}.png`);
      const publicPath = `/images/coaches/${slug}.png`;

      let hasPhoto = false;
      if (current.photo) {
        try {
          await downloadImage(current.photo, destPath);
          hasPhoto = true;
          downloaded += 1;
        } catch {
          hasPhoto = false;
        }
      }

      catalog.push({
        id: `c${i + 1}`,
        apiFootballId: current.id,
        name: displayName,
        teamName: team.name,
        teamShort: team.short,
        teamLogoUrl: teamLogos[team.short] ?? null,
        photoUrl: hasPhoto ? publicPath : null,
        marketValue: team.value,
      });

      console.log(`  ✓ ${team.short}: ${displayName} (ID ${current.id}) ${hasPhoto ? "→ foto OK" : "→ sin foto"}`);
    } catch (err) {
      console.warn(`  ✗ ${team.short}: ${err.message}`);
    }
  }

  await fs.writeFile(CATALOG_PATH, JSON.stringify(catalog, null, 2) + "\n", "utf8");
  console.log(`\n=== Resumen Entrenadores ===`);
  console.log(`  - Entrenadores sincronizados: ${catalog.length}/${LA_LIGA_26_27_TEAMS.length}`);
  console.log(`  - Fotos oficiales descargadas: ${downloaded}`);
  console.log(`  - Guardado en: src/lib/coaches-catalog.json`);
}

main().catch((err) => {
  console.error("❌ Error en sync-coaches:", err.message);
  process.exit(1);
});
