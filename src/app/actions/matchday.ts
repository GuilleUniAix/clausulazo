"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ensureRoundRobinFixturesForMatchday,
  runDailyMarketCron,
  runPostMatchdayCron,
  runPreMatchdayCron,
} from "@/lib/server/cron-engine";

async function verifyLeagueAdmin(leagueId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const { data: member } = await admin
    .from("league_members")
    .select("is_admin")
    .eq("league_id", leagueId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!member?.is_admin) {
    return { ok: false, error: "Solo el administrador de la liga puede ejecutar esta acción." };
  }
  return { ok: true };
}

export async function generateLeagueCalendarAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const check = await verifyLeagueAdmin(leagueId);
  if (!check.ok) return { ok: false, message: check.error! };

  const admin = createSupabaseAdminClient();
  const { data: league } = await admin
    .from("leagues")
    .select("current_round")
    .eq("id", leagueId)
    .single();
  if (!league) return { ok: false, message: "Liga no encontrada." };

  let { data: md } = await admin
    .from("matchdays")
    .select("id")
    .eq("league_id", leagueId)
    .eq("round_number", league.current_round)
    .maybeSingle();

  if (!md) {
    const { data: created } = await admin
      .from("matchdays")
      .insert({
        league_id: leagueId,
        round_number: league.current_round,
        start_time: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        status: "upcoming",
        is_playoff: false,
      })
      .select("id")
      .single();
    md = created;
  }

  if (!md) return { ok: false, message: "No se pudo crear la jornada." };

  const count = await ensureRoundRobinFixturesForMatchday(leagueId, md.id, league.current_round);
  if (count === 0) {
    return {
      ok: false,
      message: "Se necesitan al menos 2 mánagers en la liga para generar enfrentamientos 1v1.",
    };
  }
  return {
    ok: true,
    message: `Calendario 1v1 listo para la Jornada ${league.current_round} (${count} duelo(s)).`,
  };
}

export async function adminRunDailyMarketAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const check = await verifyLeagueAdmin(leagueId);
  if (!check.ok) return { ok: false, message: check.error! };
  const res = await runDailyMarketCron(leagueId);
  return {
    ok: true,
    message: `Mercado resuelto: ${res.resolvedPlayerTransfers} jugador(es) y ${res.resolvedCoachTransfers} entrenador(es) adjudicados, ${res.expiredOffers} oferta(s) caducada(s).`,
  };
}

export async function adminRunPreMatchdayAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const check = await verifyLeagueAdmin(leagueId);
  if (!check.ok) return { ok: false, message: check.error! };
  const res = await runPreMatchdayCron(leagueId);
  if (res.startedLeagues === 0) {
    return { ok: false, message: "La jornada actual ya está en juego o finalizada." };
  }
  return {
    ok: true,
    message: `Jornada iniciada: ${res.snapshotsCreated} alineación(es) congelada(s) en PostgreSQL.`,
  };
}

export async function adminRunPostMatchdayAction(
  leagueId: string
): Promise<{ ok: boolean; message: string }> {
  const check = await verifyLeagueAdmin(leagueId);
  if (!check.ok) return { ok: false, message: check.error! };
  const res = await runPostMatchdayCron(leagueId, { allowFallbackSimulation: true });
  if (res.finishedLeagues === 0) {
    return {
      ok: false,
      message: "La jornada debe estar 'En juego' (ejecuta primero Inicio Jornada) para liquidarla.",
    };
  }
  const srcLabel =
    res.statsSource === "api_football"
      ? "datos reales de API-Football"
      : res.statsSource === "cached"
      ? "notas guardadas en BD"
      : "notas de prueba (temporada 26/27 aún no iniciada)";
  return {
    ok: true,
    message: `Jornada liquidada con ${srcLabel}: 1v1 cerrado, primas abonadas y valores ±15% actualizados.`,
  };
}
