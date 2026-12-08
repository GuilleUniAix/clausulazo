/**
 * Sincroniza los valores de mercado REALES, variaciones diarias (+/-),
 * estados (disponible/duda/lesión) y puntos de La Liga 2026/27
 * desde la API pública de Biwenger (cf.biwenger.com) hacia Supabase PostgreSQL.
 *
 * Cruce exacto por club + dorsal (desde squads-cache.json) y nombre/slug.
 * Los canteranos fuera de Biwenger quedan en 500.000€.
 *
 * Uso: node scripts/sync-biwenger-values.mjs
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

const BIWENGER_TEAM_TO_SHORT = {
  1: "ATH",
  2: "ATM",
  3: "BAR",
  5: "CEL",
  6: "DEP",
  7: "ESP",
  8: "GET",
  10: "LEV",
  13: "RSO",
  15: "RMA",
  17: "SEV",
  18: "VAL",
  19: "VIL",
  65: "MAL",
  70: "RAY",
  75: "ELC",
  87: "BET",
  91: "ALA",
  93: "OSA",
  812: "RAC",
};

function norm(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mapStatus(st) {
  if (st === "injured" || st === "sanctioned") return "injured";
  if (st === "doubt") return "doubt";
  return "available";
}

function mapPosition(posNum) {
  if (posNum === 1) return "GK";
  if (posNum === 2) return "DEF";
  if (posNum === 3) return "MID";
  if (posNum === 4) return "FWD";
  return null;
}

async function main() {
  console.log("1) Descargando valores REALES de Biwenger (La Liga 2026/27)...");
  const res = await fetch(
    "https://cf.biwenger.com/api/v2/competitions/la-liga/data?lang=es&score=1",
    { headers: { "User-Agent": "Mozilla/5.0" } }
  );
  if (!res.ok) throw new Error(`Biwenger HTTP ${res.status}`);
  const json = await res.json();
  const biwPlayers = Object.values(json.data?.players ?? {});
  console.log(`   -> ${biwPlayers.length} jugadores oficiales cargados desde Biwenger.`);

  // Cargar dorsales locales desde squads-cache.json (apiFootballId -> dorsal)
  const dorsalByApiId = new Map();
  const cachePath = path.join(process.cwd(), "scripts", "squads-cache.json");
  if (fs.existsSync(cachePath)) {
    const squadsCache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    for (const arr of Object.values(squadsCache)) {
      for (const p of arr) {
        if (p.id && p.number) dorsalByApiId.set(Number(p.id), Number(p.number));
      }
    }
  }

  // Agrupar jugadores de Biwenger por club (short_code)
  const biwByTeam = new Map();
  for (const bp of biwPlayers) {
    const short = BIWENGER_TEAM_TO_SHORT[bp.teamID];
    if (!short) continue;
    const list = biwByTeam.get(short) ?? [];
    list.push({
      ...bp,
      normName: norm(bp.name),
      normSlug: norm(String(bp.slug || "").replace(/-/g, " ")),
    });
    biwByTeam.set(short, list);
  }

  const { data: teams } = await supabase.from("teams").select("id, short_code");
  const shortByTeamId = new Map((teams ?? []).map((t) => [t.id, t.short_code]));

  const { data: dbPlayers, error } = await supabase
    .from("players")
    .select("id, api_football_id, name, short_name, team_id, manual_market_value, manual_position");
  if (error) throw error;

  // Emparejamiento 1-a-1 estricto en 3 pasadas (un jugador de Biwenger NUNCA se asigna a 2 jugadores):
  const usedBiwIds = new Set();
  const matchByDbId = new Map();

  const hasWord = (haystack, needle) => {
    if (!needle || needle.length < 3) return false;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack);
  };

  const enrichedDb = (dbPlayers ?? []).map((pl) => ({
    ...pl,
    teamShort: shortByTeamId.get(pl.team_id) ?? "LAL",
    dorsal: dorsalByApiId.get(Number(pl.api_football_id)) ?? null,
    pNorm: norm(pl.name),
    sNorm: norm(pl.short_name),
  }));

  // PASADA 1: Coincidencia exacta de nombre o slug dentro del mismo club
  for (const pl of enrichedDb) {
    const teamBiw = (biwByTeam.get(pl.teamShort) ?? []).filter((b) => !usedBiwIds.has(b.id));
    const exact = teamBiw.find(
      (b) =>
        b.normName === pl.pNorm ||
        b.normName === pl.sNorm ||
        b.normSlug === pl.pNorm ||
        b.normSlug === pl.sNorm
    );
    if (exact) {
      usedBiwIds.add(exact.id);
      matchByDbId.set(pl.id, exact);
    }
  }

  // PASADA 2: Palabra completa exacta (ej. "Alejandro Baena Rodríguez" contiene palabra completa "baena",
  // pero "I. Rodriguez" NO contiene palabra completa "rodri")
  for (const pl of enrichedDb) {
    if (matchByDbId.has(pl.id)) continue;
    const teamBiw = (biwByTeam.get(pl.teamShort) ?? []).filter((b) => !usedBiwIds.has(b.id));
    const candidates = teamBiw.filter(
      (b) =>
        hasWord(pl.pNorm, b.normName) ||
        hasWord(pl.sNorm, b.normName) ||
        hasWord(b.normSlug, pl.sNorm) ||
        (b.normName.split(" ").length >= 2 &&
          b.normName.split(" ").every((tk) => tk.length >= 3 && hasWord(pl.pNorm, tk)))
    );
    if (candidates.length === 1) {
      usedBiwIds.add(candidates[0].id);
      matchByDbId.set(pl.id, candidates[0]);
    } else if (candidates.length > 1) {
      const byDorsal = pl.dorsal ? candidates.find((c) => Number(c.number) === pl.dorsal) : null;
      const chosen = byDorsal ?? candidates.find((c) => c.normSlug[0] === pl.pNorm[0]);
      if (chosen) {
        usedBiwIds.add(chosen.id);
        matchByDbId.set(pl.id, chosen);
      }
    }
  }

  // PASADA 3: Dorsal exacto dentro del mismo club SOLO si además comparte inicial o alguna palabra (evita canteranos con dorsal repetido)
  for (const pl of enrichedDb) {
    if (matchByDbId.has(pl.id) || !pl.dorsal) continue;
    const teamBiw = (biwByTeam.get(pl.teamShort) ?? []).filter((b) => !usedBiwIds.has(b.id));
    const byDorsal = teamBiw.find((b) => {
      if (Number(b.number) !== pl.dorsal) return false;
      const bTokens = b.normSlug.split(" ").filter((t) => t.length >= 3);
      return bTokens.some((t) => hasWord(pl.pNorm, t)) || b.normSlug[0] === pl.pNorm[0];
    });
    if (byDorsal) {
      usedBiwIds.add(byDorsal.id);
      matchByDbId.set(pl.id, byDorsal);
    }
  }

  let matched = 0;
  let unmatched = 0;
  const topSample = [];

  for (const pl of enrichedDb) {
    const teamShort = pl.teamShort;
    const match = matchByDbId.get(pl.id);

    if (match) {
      matched += 1;
      const price = Math.max(500_000, Number(match.price ?? 500_000));
      const inc = Number(match.priceIncrement ?? 0);
      const prevPrice = Math.max(500_000, price - inc);
      const fitnessArr = Array.isArray(match.fitness) ? match.fitness.filter((n) => typeof n === "number") : [];
      const lastPts = fitnessArr.length > 0 ? Number(fitnessArr[fitnessArr.length - 1]) : 0;
      const totalPts = Number(match.points ?? 0);
      const biwPos = mapPosition(match.position);

      const updatePayload = {
        status: mapStatus(match.status),
        total_points: totalPts,
        last_points: lastPts,
      };
      if (pl.manual_market_value === null) {
        updatePayload.market_value = price;
        updatePayload.previous_market_value = prevPrice;
      }
      if (pl.manual_position === null && biwPos) {
        updatePayload.position = biwPos;
      }

      await supabase.from("players").update(updatePayload).eq("id", pl.id);

      topSample.push({
        name: pl.short_name,
        biwName: match.name,
        team: teamShort,
        price,
        inc,
        pts: totalPts,
      });
    } else {
      unmatched += 1;
      if (pl.manual_market_value === null) {
        await supabase
          .from("players")
          .update({
            market_value: 500_000,
            previous_market_value: 500_000,
            total_points: 0,
            last_points: 0,
          })
          .eq("id", pl.id);
      }
    }
  }

  topSample.sort((a, b) => b.price - a.price);
  console.log(`\n✅ Sincronización Biwenger completada: ${matched} jugadores reales cruzados, ${unmatched} canteranos/no listados a 500 mil €.`);
  console.log("\nTop 15 jugadores más valiosos (valores reales Biwenger):");
  for (const p of topSample.slice(0, 15)) {
    const sign = p.inc >= 0 ? "+" : "";
    console.log(
      `  ${p.team} | ${p.name.padEnd(22)} (${p.biwName.padEnd(14)}) | ${(p.price / 1e6).toFixed(2)} M€ (${sign}${Math.round(p.inc / 1000)}k) · ${p.pts} pts`
    );
  }
  const baena = topSample.find((p) => norm(p.name).includes("baena") || norm(p.biwName).includes("baena"));
  console.log("\nComprobación Baena:", baena);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
