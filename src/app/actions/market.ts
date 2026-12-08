"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  addDays,
  addHours,
  calculateClauseCommission,
  calculateInitialClause,
  calculateSellerCompensation,
  getPlayoffClauseBlockReason,
} from "@/lib/rules";
import { formatEuros } from "@/lib/format";
import { LeagueSettings } from "@/lib/types";

async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

function mapSettingsRow(row: Record<string, unknown> | null): LeagueSettings {
  return {
    clauseCommissionRate: Number(row?.clause_commission_rate ?? 0.02),
    sellerCompensationRate: Number(row?.seller_compensation_rate ?? 0.005),
    clauseRaiseCostRatio: Number(row?.clause_raise_cost_ratio ?? 0.5),
    clauseLockDays: Number(row?.clause_lock_days ?? 7),
    initialBudgetTotal: Number(row?.initial_budget_total ?? 50_000_000),
    minSquadSize: Number(row?.min_squad_size ?? 12),
    marketDailyPlayersCount: Number(row?.market_daily_players_count ?? 10),
    marketDailyCoachesCount: Number(row?.market_daily_coaches_count ?? 3),
    marketRefreshesPerDay: (Math.max(
      1,
      Math.min(4, Number(row?.market_refreshes_per_day ?? 1))
    ) as 1 | 2 | 3 | 4),
    maxSameClubInLineup: Number(row?.max_same_club_in_lineup ?? 3),
    prizePerPoint: Number(row?.prize_per_point ?? 100_000),
    prizeH2HWin: Number(row?.prize_h2h_win ?? 1_000_000),
    captainMultipliers: {
      GK: Number(row?.captain_mult_gk ?? 2.0),
      DEF: Number(row?.captain_mult_def ?? 1.75),
      MID: Number(row?.captain_mult_mid ?? 1.5),
      FWD: Number(row?.captain_mult_fwd ?? 1.2),
    },
    activeBenchEnabled: Boolean(row?.active_bench_enabled ?? true),
    coachesEnabled: Boolean(row?.coaches_enabled ?? true),
    captainsEnabled: Boolean(row?.captains_enabled ?? true),
    victoryBonusEnabled: Boolean(row?.victory_bonus_enabled ?? true),
    allowNegativeMultipliers: Boolean(row?.allow_negative_multipliers ?? false),
    allowDecimals: Boolean(row?.allow_decimals ?? true),
    playoffsEnabled: Boolean(row?.playoffs_enabled ?? true),
    playoffClausesEnabled: Boolean(row?.playoff_clauses_enabled ?? true),
  };
}

export async function placeMarketBidAction(
  leagueId: string,
  listingId: string,
  amount: number
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const { data: listing } = await admin
    .from("market_listings")
    .select("id, base_price, players(short_name)")
    .eq("id", listingId)
    .eq("league_id", leagueId)
    .single();

  if (!listing) return { ok: false, message: "Este jugador ya no está en el mercado." };
  if (amount < Number(listing.base_price)) {
    return { ok: false, message: `La puja mínima es ${formatEuros(Number(listing.base_price))}.` };
  }

  const { error } = await admin.from("market_bids").upsert(
    {
      listing_id: listingId,
      league_id: leagueId,
      user_id: userId,
      amount: Math.round(amount),
    },
    { onConflict: "listing_id,user_id" }
  );

  if (error) return { ok: false, message: error.message };
  const pl = Array.isArray(listing.players) ? listing.players[0] : listing.players;
  return {
    ok: true,
    message: `Puja oculta registrada por ${pl?.short_name ?? "jugador"} (${formatEuros(amount)}).`,
  };
}

export async function cancelMarketBidAction(
  leagueId: string,
  listingId: string
): Promise<{ ok: boolean }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false };
  const admin = createSupabaseAdminClient();
  await admin
    .from("market_bids")
    .delete()
    .eq("league_id", leagueId)
    .eq("listing_id", listingId)
    .eq("user_id", userId);
  return { ok: true };
}

export async function placeCoachMarketBidAction(
  leagueId: string,
  coachId: string,
  amount: number
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const { data: existingCoach } = await admin
    .from("coach_rosters")
    .select("id")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingCoach) {
    return {
      ok: false,
      message: "Ya tienes 1 entrenador en propiedad (límite máximo: 1). Libéralo antes de pujar.",
    };
  }

  const { data: listing } = await admin
    .from("coach_market_listings")
    .select("id, base_price, coaches(name)")
    .eq("league_id", leagueId)
    .eq("coach_id", coachId)
    .maybeSingle();

  if (!listing) return { ok: false, message: "Este entrenador no está en el mercado hoy." };
  if (amount < Number(listing.base_price)) {
    return { ok: false, message: `La puja mínima es ${formatEuros(Number(listing.base_price))}.` };
  }

  const { error } = await admin.from("coach_market_bids").upsert(
    {
      listing_id: listing.id,
      league_id: leagueId,
      user_id: userId,
      amount: Math.round(amount),
    },
    { onConflict: "listing_id,user_id" }
  );
  if (error) return { ok: false, message: error.message };

  const c = Array.isArray(listing.coaches) ? listing.coaches[0] : listing.coaches;
  return {
    ok: true,
    message: `Puja oculta registrada por ${c?.name ?? "entrenador"} (${formatEuros(amount)}).`,
  };
}

export async function cancelCoachMarketBidAction(
  leagueId: string,
  coachId: string
): Promise<{ ok: boolean }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false };
  const admin = createSupabaseAdminClient();
  const { data: listing } = await admin
    .from("coach_market_listings")
    .select("id")
    .eq("league_id", leagueId)
    .eq("coach_id", coachId)
    .maybeSingle();
  if (listing) {
    await admin
      .from("coach_market_bids")
      .delete()
      .eq("listing_id", listing.id)
      .eq("user_id", userId);
  }
  return { ok: true };
}

/**
 * MOTOR DE CLAUSULAZO PRIVADO A CIEGAS (100% EN SERVIDOR)
 * secret_clause jamás abandona PostgreSQL/servidor hacia el cliente rival.
 */
export async function attemptClausulazoAction(
  leagueId: string,
  targetType: "player" | "coach",
  targetId: string,
  bidAmount: number
): Promise<{
  ok: boolean;
  outcome?: "executed" | "offer";
  commission?: number;
  compensation?: number;
  message: string;
}> {
  const buyerId = await getAuthenticatedUserId();
  if (!buyerId) return { ok: false, message: "Sesión no iniciada." };
  if (bidAmount <= 0) return { ok: false, message: "Introduce una puja válida." };

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const [
    { data: settingsRow },
    { data: draftRow },
    { count: memberCount },
    { data: buyerFinance },
    { data: buyerProfile },
    { data: leagueRow },
  ] = await Promise.all([
    admin.from("league_settings").select("*").eq("league_id", leagueId).single(),
    admin.from("draft_state").select("stage").eq("league_id", leagueId).maybeSingle(),
    admin.from("league_members").select("id", { count: "exact", head: true }).eq("league_id", leagueId),
    admin
      .from("league_member_finances")
      .select("member_id, budget")
      .eq("league_id", leagueId)
      .eq("user_id", buyerId)
      .single(),
    admin.from("profiles").select("username").eq("id", buyerId).single(),
    admin.from("leagues").select("current_round").eq("id", leagueId).single(),
  ]);

  const settings = mapSettingsRow(settingsRow);
  const blockReason = getPlayoffClauseBlockReason(
    draftRow?.stage ?? "inactive",
    memberCount ?? 8,
    settings
  );
  if (blockReason) return { ok: false, message: blockReason };
  if (!buyerFinance) return { ok: false, message: "No perteneces a esta liga." };

  const commission = calculateClauseCommission(bidAmount, settings.clauseCommissionRate);
  if (Number(buyerFinance.budget) < commission) {
    return {
      ok: false,
      message: `Saldo insuficiente para cubrir la comisión (${formatEuros(commission)}).`,
    };
  }

  let sellerId = "";
  let secretClause = 0;
  let marketValue = 0;
  let targetName = "";
  let rosterRowId = "";

  if (targetType === "player") {
    const { data: roster } = await admin
      .from("rosters")
      .select("id, user_id, clause_locked_until, is_playoff_protected, players(short_name, market_value, manual_market_value)")
      .eq("league_id", leagueId)
      .eq("player_id", targetId)
      .single();

    if (!roster) return { ok: false, message: "Jugador no encontrado en plantillas." };
    if (roster.user_id === buyerId) return { ok: false, message: "No puedes clausular a tu propio jugador." };
    if (
      roster.is_playoff_protected ||
      (roster.clause_locked_until && new Date(roster.clause_locked_until).getTime() > Date.now())
    ) {
      return { ok: false, message: "Este jugador tiene la cláusula bloqueada." };
    }

    const { data: secret } = await admin
      .from("roster_secrets")
      .select("secret_clause")
      .eq("roster_id", roster.id)
      .single();

    const pl = Array.isArray(roster.players) ? roster.players[0] : roster.players;
    sellerId = roster.user_id;
    rosterRowId = roster.id;
    secretClause = Number(secret?.secret_clause ?? 0);
    marketValue = Number(pl?.manual_market_value ?? pl?.market_value ?? 1_000_000);
    targetName = pl?.short_name ?? "Jugador";
  } else {
    const { data: buyerHasCoach } = await admin
      .from("coach_rosters")
      .select("id")
      .eq("league_id", leagueId)
      .eq("user_id", buyerId)
      .maybeSingle();
    if (buyerHasCoach) {
      return { ok: false, message: "Ya tienes 1 entrenador en propiedad. Libéralo primero." };
    }

    const { data: cRoster } = await admin
      .from("coach_rosters")
      .select("id, user_id, clause_locked_until, coaches(name, market_value, manual_market_value)")
      .eq("league_id", leagueId)
      .eq("coach_id", targetId)
      .single();

    if (!cRoster) return { ok: false, message: "Entrenador no encontrado." };
    if (cRoster.user_id === buyerId) return { ok: false, message: "Ya es tu entrenador." };
    if (cRoster.clause_locked_until && new Date(cRoster.clause_locked_until).getTime() > Date.now()) {
      return { ok: false, message: "Este entrenador tiene la cláusula bloqueada." };
    }

    const { data: secret } = await admin
      .from("coach_roster_secrets")
      .select("secret_clause")
      .eq("coach_roster_id", cRoster.id)
      .single();

    const c = Array.isArray(cRoster.coaches) ? cRoster.coaches[0] : cRoster.coaches;
    sellerId = cRoster.user_id;
    rosterRowId = cRoster.id;
    secretClause = Number(secret?.secret_clause ?? 0);
    marketValue = Number(c?.manual_market_value ?? c?.market_value ?? 4_000_000);
    targetName = c?.name ?? "Entrenador";
  }

  const [{ data: sellerFinance }, { data: sellerProfile }] = await Promise.all([
    admin
      .from("league_member_finances")
      .select("member_id, budget")
      .eq("league_id", leagueId)
      .eq("user_id", sellerId)
      .single(),
    admin.from("profiles").select("username").eq("id", sellerId).single(),
  ]);

  const isHit = bidAmount >= secretClause;

  if (isHit) {
    const totalCost = bidAmount + commission;
    const newClause = calculateInitialClause(bidAmount, marketValue);
    const lockedUntil = addDays(nowIso, settings.clauseLockDays);

    await admin
      .from("league_member_finances")
      .update({ budget: Number(buyerFinance.budget) - totalCost })
      .eq("member_id", buyerFinance.member_id);

    if (sellerFinance) {
      await admin
        .from("league_member_finances")
        .update({ budget: Number(sellerFinance.budget) + bidAmount })
        .eq("member_id", sellerFinance.member_id);
    }

    if (targetType === "player") {
      await admin
        .from("rosters")
        .update({
          user_id: buyerId,
          is_lined_up: false,
          clause_locked_until: lockedUntil,
          is_playoff_protected: false,
        })
        .eq("id", rosterRowId);
      await admin
        .from("roster_secrets")
        .upsert({ roster_id: rosterRowId, user_id: buyerId, secret_clause: newClause });
      await admin
        .from("ownership_history")
        .update({ released_at_round: leagueRow?.current_round ?? 1 })
        .eq("league_id", leagueId)
        .eq("player_id", targetId)
        .is("released_at_round", null);
      await admin.from("ownership_history").insert({
        league_id: leagueId,
        target_type: "player",
        player_id: targetId,
        user_id: buyerId,
        acquired_at_round: leagueRow?.current_round ?? 1,
        price: bidAmount,
        method: "clausulazo",
      });
    } else {
      await admin
        .from("coach_rosters")
        .update({ user_id: buyerId, clause_locked_until: lockedUntil })
        .eq("id", rosterRowId);
      await admin
        .from("coach_roster_secrets")
        .upsert({ coach_roster_id: rosterRowId, user_id: buyerId, secret_clause: newClause });
    }

    await admin.from("clause_attempts_offers").insert({
      league_id: leagueId,
      target_type: targetType,
      from_user_id: buyerId,
      to_user_id: sellerId,
      player_id: targetType === "player" ? targetId : null,
      coach_id: targetType === "coach" ? targetId : null,
      offer_amount: bidAmount,
      commission_paid: commission,
      seller_compensation: 0,
      status: "executed_clause",
      expires_at: nowIso,
    });

    await admin.from("activity_events").insert({
      league_id: leagueId,
      event_type: "clausulazo",
      title: `¡CLAUSULAZO! ${targetName} cambia de club`,
      description: `${buyerProfile?.username ?? "Un mánager"} ejecutó la cláusula de ${targetName} (${sellerProfile?.username ?? "rival"}) por ${formatEuros(bidAmount)}. Bloqueado ${settings.clauseLockDays} días.`,
      amount: bidAmount,
    });

    return {
      ok: true,
      outcome: "executed",
      commission,
      message: `¡CLAUSULAZO EJECUTADO! ${targetName} ya es tuyo (bloqueado ${settings.clauseLockDays} días). Comisión: ${formatEuros(commission)}.`,
    };
  }

  // Tanteo fallido (100% privado: NO escribe en activity_events)
  const compensation = calculateSellerCompensation(
    bidAmount,
    marketValue,
    settings.sellerCompensationRate
  );

  await admin
    .from("league_member_finances")
    .update({ budget: Number(buyerFinance.budget) - commission })
    .eq("member_id", buyerFinance.member_id);

  if (sellerFinance && compensation > 0) {
    await admin
      .from("league_member_finances")
      .update({ budget: Number(sellerFinance.budget) + compensation })
      .eq("member_id", sellerFinance.member_id);
  }

  await admin.from("clause_attempts_offers").insert({
    league_id: leagueId,
    target_type: targetType,
    from_user_id: buyerId,
    to_user_id: sellerId,
    player_id: targetType === "player" ? targetId : null,
    coach_id: targetType === "coach" ? targetId : null,
    offer_amount: bidAmount,
    commission_paid: commission,
    seller_compensation: compensation,
    status: "pending",
    expires_at: addHours(nowIso, 24),
  });

  return {
    ok: true,
    outcome: "offer",
    commission,
    compensation,
    message: `Cláusula no alcanzada. Has perdido ${formatEuros(commission)}, el dueño recibe ${formatEuros(compensation)} de compensación y tu puja queda como Oferta Formal (24h).`,
  };
}

export async function respondToOfferAction(
  leagueId: string,
  offerId: string,
  accept: boolean
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };

  const admin = createSupabaseAdminClient();
  const { data: offer } = await admin
    .from("clause_attempts_offers")
    .select("*")
    .eq("id", offerId)
    .eq("league_id", leagueId)
    .single();

  if (!offer || offer.status !== "pending") {
    return { ok: false, message: "La oferta ya no está pendiente." };
  }
  if (offer.to_user_id !== userId) {
    return { ok: false, message: "Solo el propietario puede responder a esta oferta." };
  }

  if (!accept) {
    await admin.from("clause_attempts_offers").update({ status: "rejected" }).eq("id", offerId);
    return { ok: true, message: "Oferta rechazada." };
  }

  const [{ data: settingsRow }, { data: buyerFin }, { data: sellerFin }, { data: leagueRow }] =
    await Promise.all([
      admin.from("league_settings").select("clause_lock_days").eq("league_id", leagueId).single(),
      admin
        .from("league_member_finances")
        .select("member_id, budget")
        .eq("league_id", leagueId)
        .eq("user_id", offer.from_user_id)
        .single(),
      admin
        .from("league_member_finances")
        .select("member_id, budget")
        .eq("league_id", leagueId)
        .eq("user_id", offer.to_user_id)
        .single(),
      admin.from("leagues").select("current_round").eq("id", leagueId).single(),
    ]);

  const lockDays = Number(settingsRow?.clause_lock_days ?? 7);
  const lockedUntil = addDays(new Date().toISOString(), lockDays);
  const amount = Number(offer.offer_amount);

  if (offer.target_type === "coach" && offer.coach_id) {
    const { data: buyerHasCoach } = await admin
      .from("coach_rosters")
      .select("id")
      .eq("league_id", leagueId)
      .eq("user_id", offer.from_user_id)
      .maybeSingle();
    if (buyerHasCoach) {
      return { ok: false, message: "El comprador ya tiene un entrenador en propiedad." };
    }
    const { data: cRoster } = await admin
      .from("coach_rosters")
      .select("id, coaches(name, market_value)")
      .eq("league_id", leagueId)
      .eq("coach_id", offer.coach_id)
      .eq("user_id", userId)
      .single();
    if (!cRoster) return { ok: false, message: "Ya no posees a este entrenador." };

    const c = Array.isArray(cRoster.coaches) ? cRoster.coaches[0] : cRoster.coaches;
    const newClause = calculateInitialClause(amount, Number(c?.market_value ?? amount));

    await admin
      .from("coach_rosters")
      .update({ user_id: offer.from_user_id, clause_locked_until: lockedUntil })
      .eq("id", cRoster.id);
    await admin
      .from("coach_roster_secrets")
      .upsert({ coach_roster_id: cRoster.id, user_id: offer.from_user_id, secret_clause: newClause });
  } else if (offer.player_id) {
    const { data: roster } = await admin
      .from("rosters")
      .select("id, players(short_name, market_value, manual_market_value)")
      .eq("league_id", leagueId)
      .eq("player_id", offer.player_id)
      .eq("user_id", userId)
      .single();
    if (!roster) return { ok: false, message: "Ya no posees a este jugador." };

    const pl = Array.isArray(roster.players) ? roster.players[0] : roster.players;
    const mVal = Number(pl?.manual_market_value ?? pl?.market_value ?? amount);
    const newClause = calculateInitialClause(amount, mVal);

    await admin
      .from("rosters")
      .update({
        user_id: offer.from_user_id,
        is_lined_up: false,
        clause_locked_until: lockedUntil,
        is_playoff_protected: false,
      })
      .eq("id", roster.id);
    await admin
      .from("roster_secrets")
      .upsert({ roster_id: roster.id, user_id: offer.from_user_id, secret_clause: newClause });
    await admin
      .from("ownership_history")
      .update({ released_at_round: leagueRow?.current_round ?? 1 })
      .eq("league_id", leagueId)
      .eq("player_id", offer.player_id)
      .is("released_at_round", null);
    await admin.from("ownership_history").insert({
      league_id: leagueId,
      target_type: "player",
      player_id: offer.player_id,
      user_id: offer.from_user_id,
      acquired_at_round: leagueRow?.current_round ?? 1,
      price: amount,
      method: "offer",
    });
  }

  if (buyerFin) {
    await admin
      .from("league_member_finances")
      .update({ budget: Number(buyerFin.budget) - amount })
      .eq("member_id", buyerFin.member_id);
  }
  if (sellerFin) {
    await admin
      .from("league_member_finances")
      .update({ budget: Number(sellerFin.budget) + amount })
      .eq("member_id", sellerFin.member_id);
  }

  await admin.from("clause_attempts_offers").update({ status: "accepted" }).eq("id", offerId);
  await admin.from("activity_events").insert({
    league_id: leagueId,
    event_type: "offer",
    title: "Traspaso acordado",
    description: `Oferta formal de ${formatEuros(amount)} aceptada entre mánagers.`,
    amount,
  });

  return { ok: true, message: "Oferta aceptada y traspaso completado." };
}

export async function toggleWatchlistAction(
  leagueId: string,
  targetType: "player" | "coach",
  targetId: string
): Promise<{ ok: boolean; watched: boolean }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, watched: false };

  const admin = createSupabaseAdminClient();
  const col = targetType === "player" ? "player_id" : "coach_id";
  const { data: existing } = await admin
    .from("watchlists")
    .select("id")
    .eq("league_id", leagueId)
    .eq("user_id", userId)
    .eq("target_type", targetType)
    .eq(col, targetId)
    .maybeSingle();

  if (existing) {
    await admin.from("watchlists").delete().eq("id", existing.id);
    return { ok: true, watched: false };
  }

  await admin.from("watchlists").insert({
    league_id: leagueId,
    user_id: userId,
    target_type: targetType,
    player_id: targetType === "player" ? targetId : null,
    coach_id: targetType === "coach" ? targetId : null,
  });
  return { ok: true, watched: true };
}

export async function sendSaleOfferAction(
  leagueId: string,
  playerId: string,
  offerAmount: number
): Promise<{ ok: boolean; message: string }> {
  const userId = await getAuthenticatedUserId();
  if (!userId) return { ok: false, message: "Sesión no iniciada." };
  if (offerAmount <= 0) return { ok: false, message: "Introduce una oferta válida." };

  const admin = createSupabaseAdminClient();
  const { data: entry } = await admin
    .from("rosters")
    .select("id, user_id, is_listed_for_sale, players(short_name, market_value, manual_market_value)")
    .eq("league_id", leagueId)
    .eq("player_id", playerId)
    .single();

  if (!entry || !entry.is_listed_for_sale) {
    return { ok: false, message: "Este jugador ya no está en venta." };
  }
  if (entry.user_id === userId) {
    return { ok: false, message: "No puedes ofertar por tu propio jugador." };
  }

  const pl = Array.isArray(entry.players) ? entry.players[0] : entry.players;
  const nowIso = new Date().toISOString();

  // Actualizar oferta pendiente previa del mismo comprador si ya existe, o crear una nueva
  const { data: existing } = await admin
    .from("clause_attempts_offers")
    .select("id")
    .eq("league_id", leagueId)
    .eq("target_type", "player")
    .eq("from_user_id", userId)
    .eq("to_user_id", entry.user_id)
    .eq("player_id", playerId)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    await admin
      .from("clause_attempts_offers")
      .update({
        offer_amount: Math.round(offerAmount),
        expires_at: addHours(nowIso, 24),
      })
      .eq("id", existing.id);
  } else {
    await admin.from("clause_attempts_offers").insert({
      league_id: leagueId,
      target_type: "player",
      from_user_id: userId,
      to_user_id: entry.user_id,
      player_id: playerId,
      offer_amount: Math.round(offerAmount),
      commission_paid: 0,
      seller_compensation: 0,
      status: "pending",
      expires_at: addHours(nowIso, 24),
    });
  }

  return {
    ok: true,
    message: `Oferta de ${formatEuros(offerAmount)} enviada por ${pl?.short_name ?? "jugador"}. El propietario podrá aceptarla o rechazarla.`,
  };
}
