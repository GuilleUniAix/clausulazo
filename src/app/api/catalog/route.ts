import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json({ connected: false, players: [], coaches: [] });
    }

    const supabase = createSupabaseAdminClient();

    const [{ data: teams, error: tErr }, { data: players, error: pErr }, { data: coaches, error: cErr }] =
      await Promise.all([
        supabase.from("teams").select("id, api_football_id, name, short_code, logo_url"),
        supabase
          .from("players")
          .select(
            "id, api_football_id, team_id, name, short_name, position, manual_position, market_value, manual_market_value, previous_market_value, total_points, last_points, status, photo_url"
          )
          .order("market_value", { ascending: false }),
        supabase
          .from("coaches")
          .select("id, api_football_id, team_id, name, market_value, manual_market_value, photo_url")
          .order("market_value", { ascending: false }),
      ]);

    if (tErr || pErr || cErr) {
      return NextResponse.json(
        { connected: false, error: tErr?.message ?? pErr?.message ?? cErr?.message },
        { status: 500 }
      );
    }

    const teamById = new Map((teams ?? []).map((t) => [t.id, t]));

    const mappedPlayers = (players ?? []).map((p) => {
      const team = teamById.get(p.team_id);
      const effectivePosition = (p.manual_position ?? p.position) as "GK" | "DEF" | "MID" | "FWD";
      const effectiveValue = Number(p.manual_market_value ?? p.market_value ?? 1_000_000);
      return {
        id: p.id,
        apiFootballId: p.api_football_id,
        name: p.name,
        shortName: p.short_name,
        teamName: team?.name ?? "La Liga",
        teamShort: team?.short_code ?? "LAL",
        teamLogoUrl: team?.logo_url ?? null,
        position: effectivePosition,
        marketValue: effectiveValue,
        previousMarketValue: Number(p.previous_market_value ?? effectiveValue),
        totalPoints: Number(p.total_points ?? 0),
        lastPoints: Number(p.last_points ?? 0),
        status: p.status as "available" | "doubt" | "injured",
        photoUrl: p.photo_url ?? null,
      };
    });

    const mappedCoaches = (coaches ?? []).map((c) => {
      const team = teamById.get(c.team_id);
      return {
        id: c.id,
        apiFootballId: c.api_football_id,
        name: c.name,
        teamName: team?.name ?? "La Liga",
        teamShort: team?.short_code ?? "LAL",
        teamLogoUrl: team?.logo_url ?? null,
        photoUrl: c.photo_url ?? null,
        marketValue: Number(c.manual_market_value ?? c.market_value ?? 4_500_000),
      };
    });

    return NextResponse.json({
      connected: true,
      counts: {
        teams: teams?.length ?? 0,
        players: mappedPlayers.length,
        coaches: mappedCoaches.length,
      },
      players: mappedPlayers,
      coaches: mappedCoaches,
    });
  } catch (err) {
    return NextResponse.json(
      { connected: false, error: err instanceof Error ? err.message : "Error cargando catálogo" },
      { status: 500 }
    );
  }
}
