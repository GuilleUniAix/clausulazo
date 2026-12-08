import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(ROOT, ".env.local");
const COACHES_CATALOG_PATH = path.join(ROOT, "src", "lib", "coaches-catalog.json");
const MANIFEST_PATH = path.join(ROOT, "src", "lib", "media-manifest.json");
const SQUADS_CACHE_PATH = path.join(ROOT, "scripts", "squads-cache.json");

const PLACEHOLDER_MD5S = new Set([
  "3e52d4ec4bb65b0a2019236c4dabd3fc", // 12934b API-Football coach placeholder
  "f512b984f93ca6915dd623351b93b531", // 8624b API-Football coach placeholder
  "430d67fd79ad0a355b212d5780886e34", // 5192b API-Football player placeholder
]);

const WIKI_SEARCH_ALIASES = {
  "Edin Terzić": ["Edin Terzić"],
  "Claudio Giraldez": ["Claudio Giráldez"],
  "Javier Aguirre": ["Javier Aguirre"],
  "Pellegrino Matarazzo": ["Pellegrino Matarazzo"],
  "Martin Anselmi": ["Martín Anselmi"],
  "Luís Manuel Ferreira de Castro": ["Luís Castro (footballer, born 1961)", "Luís Castro"],
  "Antonio Hidalgo": ["Antonio Hidalgo (footballer, born 1979)", "Antonio Hidalgo Morilla"],
  "Jose Lopez": ["José Alberto López"],
  "Juan Francisco Funes Arjona": ["Juan Francisco Funes"],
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

function md5(buf) {
  return crypto.createHash("md5").update(buf).digest("hex");
}

async function fetchWikipediaThumb(titles) {
  for (const lang of ["en", "es"]) {
    for (const title of titles) {
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
        title
      )}&prop=pageimages&format=json&pithumbsize=300&redirects=1`;
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": "ClausulazoFantasy/1.0 (local dev)" },
        });
        if (!res.ok) continue;
        const data = await res.json();
        const pages = Object.values(data.query?.pages ?? {});
        const thumb = pages[0]?.thumbnail?.source;
        if (thumb) return thumb;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

async function main() {
  await loadEnvLocal();

  // 1. Limpiar y completar fotos de los 20 entrenadores
  const coaches = JSON.parse(await fs.readFile(COACHES_CATALOG_PATH, "utf8"));
  let coachFixedWiki = 0;
  let coachCleared = 0;

  console.log("\n[1/3] Revisando fotos de los 20 entrenadores...");
  for (const c of coaches) {
    if (!c.photoUrl) continue;
    const absPath = path.join(ROOT, "public", c.photoUrl);
    try {
      const buf = await fs.readFile(absPath);
      if (!PLACEHOLDER_MD5S.has(md5(buf))) continue;

      // Era un placeholder gris de API-Football -> intentar foto real en Wikipedia
      const aliases = WIKI_SEARCH_ALIASES[c.name] ?? [c.name];
      const wikiUrl = await fetchWikipediaThumb(aliases);
      if (wikiUrl) {
        const imgRes = await fetch(wikiUrl, {
          headers: { "User-Agent": "ClausulazoFantasy/1.0 (local dev)" },
        });
        if (imgRes.ok) {
          const imgBuf = Buffer.from(await imgRes.arrayBuffer());
          if (imgBuf.length > 1500) {
            await fs.writeFile(absPath, imgBuf);
            coachFixedWiki += 1;
            console.log(`  ✓ ${c.name} (${c.teamShort}) -> foto real descargada de Wikipedia`);
            continue;
          }
        }
      }

      // Si no hay foto real, quitar placeholder para usar nuestro avatar limpio con camiseta/iniciales
      await fs.unlink(absPath).catch(() => {});
      c.photoUrl = null;
      coachCleared += 1;
      console.log(`  • ${c.name} (${c.teamShort}) -> placeholder gris eliminado (usará avatar del club)`);
    } catch {
      c.photoUrl = null;
    }
  }
  await fs.writeFile(COACHES_CATALOG_PATH, JSON.stringify(coaches, null, 2) + "\n", "utf8");
  console.log(`  Entrenadores actualizados: ${coachFixedWiki} fotos reales nuevas, ${coachCleared} placeholders limpiados.`);

  // 2. Limpiar los 3 placeholders grises en public/images/players y media-manifest.json
  console.log("\n[2/3] Limpiando placeholders grises en jugadores locales...");
  const manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, "utf8"));
  let playerCleared = 0;
  for (const [pid, relPath] of Object.entries(manifest.playerPhotos ?? {})) {
    if (!relPath) continue;
    const absPath = path.join(ROOT, "public", relPath);
    try {
      const buf = await fs.readFile(absPath);
      if (PLACEHOLDER_MD5S.has(md5(buf))) {
        await fs.unlink(absPath).catch(() => {});
        manifest.playerPhotos[pid] = null;
        playerCleared += 1;
      }
    } catch {
      manifest.playerPhotos[pid] = null;
    }
  }
  await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`  Jugadores locales limpiados: ${playerCleared}`);

  // 3. Actualizar Supabase: sincronizar fotos de entrenadores y corregir precios de canteranos (dorsal > 25 o null)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    console.log("\n[3/3] Actualizando Supabase (entrenadores + valores realistas de canteranos)...");
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    for (const c of coaches) {
      await supabase
        .from("coaches")
        .update({ photo_url: c.photoUrl })
        .eq("api_football_id", c.apiFootballId);
    }

    // Ajustar valor de canteranos (sin dorsal o dorsal > 25) para que no valgan 15M€
    const squadsCache = JSON.parse(await fs.readFile(SQUADS_CACHE_PATH, "utf8"));
    const youthApiIds = [];
    for (const squad of Object.values(squadsCache)) {
      for (const p of squad) {
        if (!p.number || p.number > 25) {
          youthApiIds.push(p.id);
        }
      }
    }

    if (youthApiIds.length > 0) {
      for (let i = 0; i < youthApiIds.length; i += 100) {
        const batch = youthApiIds.slice(i, i + 100);
        await supabase
          .from("players")
          .update({ market_value: 750_000, previous_market_value: 750_000 })
          .in("api_football_id", batch)
          .is("manual_market_value", null);
      }
    }
    console.log(`  ✓ Supabase actualizado (${coaches.length} entrenadores + ${youthApiIds.length} canteranos revalorizados a 750 mil €).`);
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
