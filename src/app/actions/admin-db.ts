"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Position } from "@/lib/types";

async function assertAuthenticatedAdmin(): Promise<{ ok: boolean; email?: string; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Debes iniciar sesión para acceder al panel Admin BD." };

  const admin = createSupabaseAdminClient();
  // Comprobar que el usuario es administrador de al menos una liga (o está en entorno local)
  const { data: adminRow } = await admin
    .from("league_members")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_admin", true)
    .limit(1)
    .maybeSingle();

  const allowedEmails = (process.env.ADMIN_BD_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (allowedEmails.length > 0 && !allowedEmails.includes((user.email ?? "").toLowerCase())) {
    return { ok: false, error: "Tu cuenta no está autorizada en ADMIN_BD_EMAILS." };
  }

  if (!adminRow && allowedEmails.length === 0) {
    // Permitir si aún no ha creado ninguna liga, o si es admin de alguna
    const { count } = await admin
      .from("league_members")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if ((count ?? 0) > 0) {
      return { ok: false, error: "Solo un administrador de liga puede acceder al editor Admin BD." };
    }
  }

  return { ok: true, email: user.email ?? "" };
}

export interface AdminPlayerRow {
  id: string;
  apiFootballId: number;
  name: string;
  shortName: string;
  teamId: number;
  teamShort: string;
  teamName: string;
  position: Position;
  manualPosition: Position | null;
  marketValue: number;
  manualMarketValue: number | null;
  totalPoints: number;
  lastPoints: number;
  status: "available" | "doubt" | "injured";
  photoUrl: string | null;
}

export interface AdminCoachRow {
  id: string;
  name: string;
  teamShort: string;
  teamName: string;
  marketValue: number;
  manualMarketValue: number | null;
  photoUrl: string | null;
}

export interface AdminLeagueOverview {
  id: string;
  name: string;
  inviteCode: string;
  currentRound: number;
  members: Array<{
    memberId: string;
    userId: string;
    username: string;
    teamName: string;
    isAdmin: boolean;
    budget: number;
    squadCount: number;
  }>;
}

export async function loadAdminDbDataAction(): Promise<{
  ok: boolean;
  error?: string;
  teams: { id: number; name: string; shortCode: string }[];
  players: AdminPlayerRow[];
  coaches: AdminCoachRow[];
  leagues: AdminLeagueOverview[];
}> {
  const auth = await assertAuthenticatedAdmin();
  if (!auth.ok) {
    return { ok: false, error: auth.error, teams: [], players: [], coaches: [], leagues: [] };
  }

  const admin = createSupabaseAdminClient();
  const [
    { data: teams },
    { data: players },
    { data: coaches },
    { data: leagues },
    { data: members },
    { data: finances },
    { data: rosters },
  ] = await Promise.all([
    admin.from("teams").select("id, name, short_code").order("name", { ascending: true }),
    admin.from("players").select("*").order("market_value", { ascending: false }),
    admin.from("coaches").select("*").order("market_value", { ascending: false }),
    admin.from("leagues").select("id, name, invite_code, current_round").order("created_at", { ascending: false }),
    admin.from("league_members").select("id, league_id, user_id, team_name, is_admin, profiles(username)"),
    admin.from("league_member_finances").select("member_id, budget"),
    admin.from("rosters").select("league_id, user_id"),
  ]);

  const teamMap = new Map((teams ?? []).map((t) => [t.id, t]));
  const financeMap = new Map((finances ?? []).map((f) => [f.member_id, Number(f.budget)]));

  const squadCountMap = new Map<string, number>();
  for (const r of rosters ?? []) {
    const k = `${r.league_id}_${r.user_id}`;
    squadCountMap.set(k, (squadCountMap.get(k) ?? 0) + 1);
  }

  return {
    ok: true,
    teams: (teams ?? []).map((t) => ({ id: t.id, name: t.name, shortCode: t.short_code })),
    players: (players ?? []).map((p) => {
      const tm = teamMap.get(p.team_id);
      return {
        id: p.id,
        apiFootballId: p.api_football_id,
        name: p.name,
        shortName: p.short_name,
        teamId: p.team_id,
        teamShort: tm?.short_code ?? "LAL",
        teamName: tm?.name ?? "La Liga",
        position: p.position as Position,
        manualPosition: (p.manual_position as Position | null) ?? null,
        marketValue: Number(p.market_value ?? 500_000),
        manualMarketValue: p.manual_market_value !== null ? Number(p.manual_market_value) : null,
        totalPoints: Number(p.total_points ?? 0),
        lastPoints: Number(p.last_points ?? 0),
        status: p.status,
        photoUrl: p.photo_url ?? null,
      };
    }),
    coaches: (coaches ?? []).map((c) => {
      const tm = teamMap.get(c.team_id);
      return {
        id: c.id,
        name: c.name,
        teamShort: tm?.short_code ?? "LAL",
        teamName: tm?.name ?? "La Liga",
        marketValue: Number(c.market_value ?? 4_000_000),
        manualMarketValue: c.manual_market_value !== null ? Number(c.manual_market_value) : null,
        photoUrl: c.photo_url ?? null,
      };
    }),
    leagues: (leagues ?? []).map((lg) => ({
      id: lg.id,
      name: lg.name,
      inviteCode: lg.invite_code,
      currentRound: lg.current_round,
      members: (members ?? [])
        .filter((m) => m.league_id === lg.id)
        .map((m) => {
          const prof = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
          return {
            memberId: m.id,
            userId: m.user_id,
            username: prof?.username ?? "Mánager",
            teamName: m.team_name,
            isAdmin: Boolean(m.is_admin),
            budget: financeMap.get(m.id) ?? 0,
            squadCount: squadCountMap.get(`${lg.id}_${m.user_id}`) ?? 0,
          };
        }),
    })),
  };
}

export async function adminUpdatePlayerAction(input: {
  id: string;
  manualPosition: Position | null;
  manualMarketValue: number | null;
  marketValue: number;
  status: "available" | "doubt" | "injured";
  totalPoints: number;
  lastPoints: number;
  photoUrl: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const auth = await assertAuthenticatedAdmin();
  if (!auth.ok) return { ok: false, message: auth.error! };

  const admin = createSupabaseAdminClient();
  const effectiveVal = Math.max(500_000, Math.round(input.manualMarketValue ?? input.marketValue));

  const { error } = await admin
    .from("players")
    .update({
      manual_position: input.manualPosition,
      manual_market_value: input.manualMarketValue !== null ? effectiveVal : null,
      market_value: effectiveVal,
      status: input.status,
      total_points: Math.round(input.totalPoints),
      last_points: Math.round(input.lastPoints),
      photo_url: input.photoUrl?.trim() ? input.photoUrl.trim() : null,
    })
    .eq("id", input.id);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Jugador actualizado en Supabase." };
}

export async function adminBulkResetNoPhotoPlayersAction(
  targetValue = 500_000
): Promise<{ ok: boolean; message: string }> {
  const auth = await assertAuthenticatedAdmin();
  if (!auth.ok) return { ok: false, message: auth.error! };

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("players")
    .update({
      market_value: targetValue,
      previous_market_value: targetValue,
    })
    .is("photo_url", null)
    .is("manual_market_value", null)
    .select("id");

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: `${data?.length ?? 0} jugadores sin foto ajustados a ${(targetValue / 1000).toFixed(0)} mil €.`,
  };
}

export async function adminUpdateCoachAction(input: {
  id: string;
  marketValue: number;
  photoUrl: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const auth = await assertAuthenticatedAdmin();
  if (!auth.ok) return { ok: false, message: auth.error! };

  const admin = createSupabaseAdminClient();
  const val = Math.max(500_000, Math.round(input.marketValue));
  const { error } = await admin
    .from("coaches")
    .update({
      market_value: val,
      manual_market_value: val,
      photo_url: input.photoUrl?.trim() ? input.photoUrl.trim() : null,
    })
    .eq("id", input.id);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Entrenador actualizado en Supabase." };
}

export async function adminUpdateMemberBudgetAction(
  memberId: string,
  budget: number
): Promise<{ ok: boolean; message: string }> {
  const auth = await assertAuthenticatedAdmin();
  if (!auth.ok) return { ok: false, message: auth.error! };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("league_member_finances")
    .update({ budget: Math.round(budget), updated_at: new Date().toISOString() })
    .eq("member_id", memberId);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Saldo actualizado en Supabase." };
}
