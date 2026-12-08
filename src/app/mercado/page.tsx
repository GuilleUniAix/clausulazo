"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Clock,
  Eye,
  Lock,
  Search,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { Coach, CoachRosterEntry, Player, Position, Profile, RosterEntry } from "@/lib/types";
import { getMarketRefreshSchedule, getPlayoffClauseBlockReason, isClauseLocked } from "@/lib/rules";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";
import { PlayerAvatar } from "@/components/ui/player-avatar";
import { TeamCrest } from "@/components/ui/team-crest";
import { PointsPill } from "@/components/ui/points-badge";
import { ClausulazoModal } from "@/components/modals/clausulazo-modal";
import { CoachClausulazoModal } from "@/components/modals/coach-clausulazo-modal";

export default function MercadoPage() {
  const {
    state,
    activeUser,
    playerMap,
    coachMap,
    profileMap,
    placeMarketBid,
    cancelMarketBid,
    placeCoachMarketBid,
    cancelCoachMarketBid,
    toggleListPlayerForSale,
    acceptComputerOffer,
    sendSaleOffer,
    respondToOffer,
    toggleWatchlist,
    toggleCoachWatchlist,
  } = useLeague();

  const [tab, setTab] = useState<
    "free" | "for_sale" | "my_sales" | "rivals" | "coaches" | "search" | "watchlist"
  >("free");
  const [bidInputs, setBidInputs] = useState<Record<string, string>>({});
  const [saleOfferInputs, setSaleOfferInputs] = useState<Record<string, string>>({});
  const [coachBidInputs, setCoachBidInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Filtros compartidos y ordenación clicable
  const [search, setSearch] = useState("");
  const [posFilter, setPosFilter] = useState<Position | "ALL">("ALL");
  const [ownerFilter, setOwnerFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"all" | "free" | "owned" | "market">("all");
  const [sortKey, setSortKey] = useState<"value" | "total" | "media">("value");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const getWeightedAvg = (p: Player): number => {
    const pj = p.seasonStats?.matchesPlayed ?? 0;
    if (pj > 0) {
      const seasonAvg = p.totalPoints / pj;
      return Math.round(seasonAvg * 0.6 + p.lastPoints * 0.4);
    }
    return Math.round(p.lastPoints);
  };

  const toggleSort = (key: "value" | "total" | "media") => {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const comparePlayers = React.useCallback(
    (a: Player, b: Player) => {
      const valA =
        sortKey === "value"
          ? a.marketValue
          : sortKey === "total"
          ? a.totalPoints
          : getWeightedAvg(a);
      const valB =
        sortKey === "value"
          ? b.marketValue
          : sortKey === "total"
          ? b.totalPoints
          : getWeightedAvg(b);
      return sortDir === "desc" ? valB - valA : valA - valB;
    },
    [sortKey, sortDir]
  );

  // Modales de clausulazo
  const [clauseTarget, setClauseTarget] = useState<{
    player: Player;
    rosterEntry: RosterEntry;
    owner: Profile;
  } | null>(null);

  const [coachClauseTarget, setCoachClauseTarget] = useState<{
    coach: Coach;
    rosterEntry: CoachRosterEntry;
    owner: Profile;
  } | null>(null);

  const myWatchlist = useMemo(
    () => state.watchlists[activeUser.id] ?? [],
    [state.watchlists, activeUser.id]
  );
  const myCoachWatchlist = useMemo(
    () => state.coachWatchlists?.[activeUser.id] ?? [],
    [state.coachWatchlists, activeUser.id]
  );
  const watchlistSet = useMemo(() => new Set(myWatchlist), [myWatchlist]);
  const coachWatchlistSet = useMemo(() => new Set(myCoachWatchlist), [myCoachWatchlist]);
  const marketListingSet = useMemo(
    () => new Set(state.marketListings.map((l) => l.playerId)),
    [state.marketListings]
  );
  const rosterByPlayerId = useMemo(
    () => new Map(state.rosters.map((r) => [r.playerId, r])),
    [state.rosters]
  );

  const forSaleEntries = useMemo(() => {
    return state.rosters
      .filter((r) => r.isListedForSale)
      .map((r) => ({
        entry: r,
        player: playerMap.get(r.playerId),
        owner: profileMap.get(r.userId),
      }))
      .filter((x): x is { entry: RosterEntry; player: Player; owner: Profile } =>
        Boolean(x.player && x.owner)
      )
      .sort((a, b) => b.player.marketValue - a.player.marketValue);
  }, [state.rosters, playerMap, profileMap]);

  const myForSaleEntries = useMemo(
    () => forSaleEntries.filter((x) => x.entry.userId === activeUser.id),
    [forSaleEntries, activeUser.id]
  );

  const myBidsByListing = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of state.marketBids) {
      if (b.userId === activeUser.id) map.set(b.listingId, b.amount);
    }
    return map;
  }, [state.marketBids, activeUser.id]);

  const myCoachBids = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of state.coachMarketBids ?? []) {
      if (b.userId === activeUser.id) map.set(b.coachId, b.amount);
    }
    return map;
  }, [state.coachMarketBids, activeUser.id]);

  const rivalEntries = useMemo(() => {
    return state.rosters
      .filter((r) => r.userId !== activeUser.id)
      .map((r) => ({
        entry: r,
        player: playerMap.get(r.playerId),
        owner: profileMap.get(r.userId),
      }))
      .filter(
        (item): item is { entry: RosterEntry; player: Player; owner: Profile } =>
          Boolean(item.player && item.owner)
      )
      .filter(({ player, owner }) => {
        if (posFilter !== "ALL" && player.position !== posFilter) return false;
        if (ownerFilter !== "ALL" && owner.id !== ownerFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            player.name.toLowerCase().includes(q) ||
            player.teamName.toLowerCase().includes(q) ||
            owner.username.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => comparePlayers(a.player, b.player));
  }, [state.rosters, activeUser.id, playerMap, profileMap, posFilter, ownerFilter, search, comparePlayers]);

  const allLeaguePlayers = useMemo(() => {
    return state.players
      .filter((p) => {
        if (posFilter !== "ALL" && p.position !== posFilter) return false;
        const owned = rosterByPlayerId.has(p.id);
        const inMarket = marketListingSet.has(p.id);
        if (statusFilter === "free" && owned) return false;
        if (statusFilter === "owned" && !owned) return false;
        if (statusFilter === "market" && !inMarket) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            p.name.toLowerCase().includes(q) ||
            p.teamName.toLowerCase().includes(q) ||
            p.teamShort.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort(comparePlayers);
  }, [state.players, posFilter, statusFilter, search, rosterByPlayerId, marketListingSet, comparePlayers]);

  const handlePlaceBid = (listingId: string, basePrice: number) => {
    const raw = bidInputs[listingId] ?? (basePrice / 1_000_000).toFixed(2);
    const amount = Math.round(parseFloat(raw.replace(",", ".")) * 1_000_000) || 0;
    const res = placeMarketBid(listingId, amount);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handlePlaceCoachBid = (coachId: string, basePrice: number) => {
    const raw = coachBidInputs[coachId] ?? (basePrice / 1_000_000).toFixed(2);
    const amount = Math.round(parseFloat(raw.replace(",", ".")) * 1_000_000) || 0;
    const res = placeCoachMarketBid(coachId, amount);
    setFeedback({ ok: res.ok, text: res.message });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Fichajes, Clausulazos, Buscador y Watchlist
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">Mercado</h1>
        </div>

        <div className="flex flex-wrap rounded-md border border-slate-200 bg-white p-1 gap-0.5">
          <button
            type="button"
            onClick={() => setTab("free")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "free" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Mercado ({state.marketListings.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("for_sale")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "for_sale" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            En venta ({forSaleEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("my_sales")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "my_sales" ? "bg-amber-600 text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Mis ventas ({myForSaleEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("rivals")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "rivals" ? "bg-[#DC2626] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Rivales ({rivalEntries.length})
          </button>
          {state.settings.coachesEnabled && (
            <button
              type="button"
              onClick={() => setTab("coaches")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
                tab === "coaches"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Entrenadores ({state.coachMarketIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("search")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "search" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Buscador ({state.players.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("watchlist")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "watchlist"
                ? "bg-[#D97706] text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Watchlist ({myWatchlist.length + myCoachWatchlist.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: MERCADO LIBRE DIARIO */}
      {tab === "free" && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Clock className="h-4 w-4 text-slate-400" />
              <span>
                Pujas ocultas · Renovación automática:{" "}
                <strong className="text-slate-800">
                  {getMarketRefreshSchedule(state.settings.marketRefreshesPerDay ?? 1).hoursLabel}
                </strong>
                .
              </span>
            </div>
            <span className="text-xs font-semibold text-slate-700 tabular-nums">
              Tus pujas hoy: {myBidsByListing.size}
            </span>
          </div>

          {state.marketListings.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No hay jugadores en el escaparate diario ahora mismo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-2.5">Pos</th>
                    <th className="px-4 py-2.5">Jugador</th>
                    <th className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleSort("media")}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                          sortKey === "media" ? "text-[#14532D]" : ""
                        }`}
                      >
                        Media
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("total")}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                          sortKey === "total" ? "text-[#14532D]" : ""
                        }`}
                      >
                        Total
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("value")}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                          sortKey === "value" ? "text-[#14532D]" : ""
                        }`}
                      >
                        Precio Base
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">Tu Puja Oculta (M€)</th>
                    <th className="px-4 py-2.5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...state.marketListings]
                    .sort((a, b) => {
                      const pa = playerMap.get(a.playerId);
                      const pb = playerMap.get(b.playerId);
                      if (!pa || !pb) return 0;
                      return comparePlayers(pa, pb);
                    })
                    .map((listing) => {
                    const p = playerMap.get(listing.playerId);
                    if (!p) return null;
                    const existingBid = myBidsByListing.get(listing.id);
                    const watched = watchlistSet.has(p.id);
                    const inputVal =
                      bidInputs[listing.id] ??
                      ((existingBid ?? listing.basePrice) / 1_000_000).toFixed(2);

                    return (
                      <tr key={listing.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <PositionBadge position={p.position} compact />
                        </td>
                        <td className="px-4 py-2.5">
                          <Link href={`/jugador/${p.id}`} className="group flex items-center gap-2.5">
                            <PlayerAvatar
                              photoUrl={p.photoUrl}
                              name={p.name}
                              teamShort={p.teamShort}
                              teamLogoUrl={p.teamLogoUrl}
                              size="sm"
                            />
                            <div>
                              <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                                {p.name}
                              </p>
                              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                                <TeamCrest teamShort={p.teamShort} logoUrl={p.teamLogoUrl} size={14} />
                                <span>{p.teamName}</span>
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <PointsPill points={getWeightedAvg(p)} size="sm" />
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
                          {p.totalPoints}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                          {formatEuros(listing.basePrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              min={(listing.basePrice / 1_000_000).toFixed(2)}
                              value={inputVal}
                              onChange={(e) =>
                                setBidInputs((prev) => ({ ...prev, [listing.id]: e.target.value }))
                              }
                              className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs font-semibold tabular-nums focus:border-[#14532D] focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500">M€</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleWatchlist(p.id)}
                              title={watched ? "Quitar de Watchlist" : "Añadir a Watchlist"}
                              className={`rounded border p-1 ${
                                watched
                                  ? "border-amber-300 bg-amber-50 text-amber-700"
                                  : "border-slate-200 text-slate-400 hover:text-slate-700"
                              }`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePlaceBid(listing.id, listing.basePrice)}
                              className="rounded bg-[#14532D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1B4332]"
                            >
                              {existingBid ? "Actualizar" : "Pujar"}
                            </button>
                            {existingBid && (
                              <button
                                type="button"
                                onClick={() => {
                                  cancelMarketBid(listing.id);
                                  setFeedback({ ok: true, text: `Puja por ${p.shortName} retirada.` });
                                }}
                                title="Retirar puja"
                                className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 1b / 1c: EN VENTA (TODOS) Y MIS VENTAS */}
      {(tab === "for_sale" || tab === "my_sales") && (() => {
        const list = tab === "my_sales" ? myForSaleEntries : forSaleEntries;
        return (
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 text-xs text-slate-600">
              <span>
                {tab === "my_sales"
                  ? "Tus jugadores puestos en venta. Acepta la oferta de La Máquina (±5%) tras el cambio de mercado o cualquier oferta de un rival."
                  : "Jugadores puestos en venta por los mánagers de la liga. Puedes enviarles ofertas sin comisión."}
              </span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {list.length} jugador(es)
              </span>
            </div>

            {list.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                {tab === "my_sales"
                  ? "No tienes ningún jugador en venta ahora mismo. Puedes poner jugadores en venta desde Mi Equipo."
                  : "Ningún mánager ha puesto jugadores en venta todavía."}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {list.map(({ entry, player, owner }) => {
                  const isMine = entry.userId === activeUser.id;
                  const defaultOffer = (player.marketValue / 1_000_000).toFixed(2);
                  const inputVal = saleOfferInputs[player.id] ?? defaultOffer;
                  const pendingOffers = state.clauseOffers.filter(
                    (o) =>
                      o.status === "pending" &&
                      o.targetType !== "coach" &&
                      o.playerId === player.id &&
                      o.toUserId === activeUser.id
                  );

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3 min-w-[220px]">
                        <PositionBadge position={player.position} compact />
                        <PlayerAvatar
                          photoUrl={player.photoUrl}
                          name={player.name}
                          teamShort={player.teamShort}
                          teamLogoUrl={player.teamLogoUrl}
                          teamName={player.teamName}
                          size="sm"
                          showCrest
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/jugador/${player.id}`}
                            className="font-semibold text-slate-900 hover:text-[#14532D] hover:underline"
                          >
                            {player.name}
                          </Link>
                          <p className="text-[11px] text-slate-500">
                            {player.teamName} · Dueño:{" "}
                            <strong className="text-slate-700">
                              {isMine ? "Tú" : `${owner.teamName} (${owner.username})`}
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">Valor</p>
                          <p className="font-bold text-slate-900 tabular-nums">
                            {formatEuros(player.marketValue)}
                          </p>
                        </div>

                        {isMine ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {entry.computerOfferAmount ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = acceptComputerOffer(player.id);
                                  setFeedback({ ok: res.ok, text: res.message });
                                }}
                                className="rounded bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332] tabular-nums"
                              >
                                Aceptar Máquina ({formatEuros(entry.computerOfferAmount)})
                              </button>
                            ) : (
                              <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
                                Oferta Máquina (±5%) en próx. mercado
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const res = toggleListPlayerForSale(player.id);
                                setFeedback({ ok: res.ok, text: res.message });
                              }}
                              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Retirar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.1"
                              min="0.5"
                              value={inputVal}
                              onChange={(e) =>
                                setSaleOfferInputs((prev) => ({
                                  ...prev,
                                  [player.id]: e.target.value,
                                }))
                              }
                              className="w-24 rounded border border-slate-300 px-2 py-1 text-right text-xs font-semibold tabular-nums focus:border-[#14532D] focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500">M€</span>
                            <button
                              type="button"
                              onClick={() => {
                                const amount =
                                  Math.round(parseFloat(inputVal.replace(",", ".")) * 1_000_000) ||
                                  0;
                                const res = sendSaleOffer(player.id, amount);
                                setFeedback({ ok: res.ok, text: res.message });
                              }}
                              className="rounded bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                            >
                              Ofertar
                            </button>
                          </div>
                        )}
                      </div>

                      {isMine && pendingOffers.length > 0 && (
                        <div className="w-full rounded border border-amber-200 bg-amber-50/70 p-2.5 space-y-1.5">
                          <p className="text-[11px] font-semibold text-amber-900">
                            Ofertas de rivales ({pendingOffers.length}):
                          </p>
                          {pendingOffers.map((of) => {
                            const buyer = profileMap.get(of.fromUserId);
                            return (
                              <div
                                key={of.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-800">
                                  <strong>{buyer?.username ?? "Rival"}</strong> ofrece{" "}
                                  <strong className="text-[#14532D] tabular-nums">
                                    {formatEuros(of.offerAmount)}
                                  </strong>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = respondToOffer(of.id, true);
                                      setFeedback({ ok: res.ok, text: res.message });
                                    }}
                                    className="rounded bg-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1B4332]"
                                  >
                                    Aceptar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = respondToOffer(of.id, false);
                                      setFeedback({ ok: res.ok, text: res.message });
                                    }}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    Rechazar
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* TAB 2: RIVALES */}
      {tab === "rivals" && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-3.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar jugador, equipo o mánager..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#14532D] focus:outline-none"
              />
            </div>

            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value as Position | "ALL")}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Todas las posiciones</option>
              <option value="GK">Porteros (POR)</option>
              <option value="DEF">Defensas (DEF)</option>
              <option value="MID">Centrocampistas (MED)</option>
              <option value="FWD">Delanteros (DEL)</option>
            </select>

            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Todos los rivales</option>
              {state.profiles
                .filter((p) => p.id !== activeUser.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.username} — {p.teamName}
                  </option>
                ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            {(() => {
              const poBlock = getPlayoffClauseBlockReason(
                state.playoffs.stage,
                state.profiles.length,
                state.settings
              );
              return poBlock ? (
                <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>{poBlock}</span>
                </div>
              ) : null;
            })()}
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Pos</th>
                  <th className="px-4 py-2.5">Jugador</th>
                  <th className="px-3 py-2.5">Propietario</th>
                  <th className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleSort("media")}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "media" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Media
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("total")}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "total" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Total
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("value")}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "value" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Valor
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rivalEntries.map(({ entry, player, owner }) => {
                  const playoffReason = getPlayoffClauseBlockReason(
                    state.playoffs.stage,
                    state.profiles.length,
                    state.settings
                  );
                  const locked = isClauseLocked(entry, state.simulatedDate) || Boolean(playoffReason);
                  const lockTooltip = entry.isPlayoffProtected
                    ? "Blindado con Candado de Playoffs"
                    : entry.clauseLockedUntil &&
                      new Date(entry.clauseLockedUntil).getTime() >
                        new Date(state.simulatedDate).getTime()
                    ? `Blindado hasta ${formatShortDate(entry.clauseLockedUntil)}`
                    : playoffReason ?? "";
                  const watched = watchlistSet.has(player.id);
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <PositionBadge position={player.position} compact />
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/jugador/${player.id}`} className="group flex items-center gap-2.5">
                          <PlayerAvatar
                            photoUrl={player.photoUrl}
                            name={player.name}
                            teamShort={player.teamShort}
                            teamLogoUrl={player.teamLogoUrl}
                            size="sm"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                                {player.name}
                              </p>
                              {locked && (
                                <span
                                  title={lockTooltip}
                                  className={`inline-flex items-center rounded p-0.5 ${
                                    entry.isPlayoffProtected
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-slate-100 text-slate-500"
                                  }`}
                                >
                                  <Lock className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-slate-500">
                              <TeamCrest teamShort={player.teamShort} logoUrl={player.teamLogoUrl} size={14} />
                              <span>{player.teamName}</span>
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/club/${owner.id}`}
                          className="font-medium text-slate-800 hover:text-[#14532D] hover:underline"
                        >
                          {owner.teamName}
                        </Link>
                        <p className="text-[11px] text-slate-500">{owner.username}</p>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <PointsPill points={getWeightedAvg(player)} size="sm" />
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
                        {player.totalPoints}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatEuros(player.marketValue)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleWatchlist(player.id)}
                            title={watched ? "Quitar de Watchlist" : "Añadir a Watchlist"}
                            className={`rounded border p-1 ${
                              watched
                                ? "border-amber-300 bg-amber-50 text-amber-700"
                                : "border-slate-200 text-slate-400 hover:text-slate-700"
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={locked}
                            title={lockTooltip || "Intentar clausulazo a ciegas"}
                            onClick={() => setClauseTarget({ player, rosterEntry: entry, owner })}
                            className={`inline-flex items-center gap-1 rounded px-3 py-1 text-xs font-semibold ${
                              locked
                                ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                                : "bg-[#DC2626] text-white hover:bg-red-700"
                            }`}
                          >
                            {locked ? (
                              <Lock className="h-3.5 w-3.5" />
                            ) : (
                              <ShieldAlert className="h-3.5 w-3.5" />
                            )}
                            Clausulazo
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: ENTRENADORES (PUJAS OCULTAS + CLAUSULAZOS IGUAL QUE JUGADORES) */}
      {tab === "coaches" && state.settings.coachesEnabled && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Entrenadores Libres Hoy ({state.coachMarketIds.length}) — Pujas Ocultas
                </h2>
                <p className="text-[11px] text-slate-500">
                  Se resuelven a las 06:00 AM igual que los jugadores. Máx. 1 entrenador en propiedad.
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                Tus pujas hoy: {myCoachBids.size}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {state.coachMarketIds.map((cid) => {
                const c = coachMap.get(cid);
                if (!c) return null;
                const existingBid = myCoachBids.get(c.id);
                const watched = coachWatchlistSet.has(c.id);
                const inputVal =
                  coachBidInputs[c.id] ??
                  ((existingBid ?? c.marketValue) / 1_000_000).toFixed(2);
                return (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 text-xs"
                  >
                    <Link
                      href={`/entrenador/${c.id}`}
                      className="group flex items-center gap-3"
                    >
                      <PlayerAvatar
                        photoUrl={c.photoUrl}
                        name={c.name}
                        teamShort={c.teamShort}
                        teamLogoUrl={c.teamLogoUrl}
                        teamName={c.teamName}
                        size="sm"
                        showCrest
                      />
                      <div>
                        <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {c.teamName} (+20% sinergia) · Base {formatEuros(c.marketValue)}
                        </p>
                      </div>
                    </Link>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        min={(c.marketValue / 1_000_000).toFixed(2)}
                        value={inputVal}
                        onChange={(e) =>
                          setCoachBidInputs((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs font-semibold tabular-nums"
                      />
                      <span className="text-[11px] text-slate-500">M€</span>
                      <button
                        type="button"
                        onClick={() => toggleCoachWatchlist(c.id)}
                        title={watched ? "Quitar de Watchlist" : "Añadir a Watchlist"}
                        className={`rounded border p-1 ${
                          watched
                            ? "border-amber-300 bg-amber-50 text-amber-700"
                            : "border-slate-200 text-slate-400 hover:text-slate-700"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlaceCoachBid(c.id, c.marketValue)}
                        className="rounded bg-[#14532D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1B4332]"
                      >
                        {existingBid ? "Actualizar" : "Pujar"}
                      </button>
                      {existingBid && (
                        <button
                          type="button"
                          onClick={() => {
                            cancelCoachMarketBid(c.id);
                            setFeedback({ ok: true, text: `Puja por ${c.name} retirada.` });
                          }}
                          className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Entrenadores de Rivales (Clausulables a ciegas)
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {state.coachRosters
                .filter((cr) => cr.userId !== activeUser.id)
                .map((cr) => {
                  const c = coachMap.get(cr.coachId);
                  const owner = profileMap.get(cr.userId);
                  if (!c || !owner) return null;
                  const watched = coachWatchlistSet.has(c.id);
                  const locked = Boolean(
                    cr.clauseLockedUntil &&
                      new Date(cr.clauseLockedUntil).getTime() >
                        new Date(state.simulatedDate).getTime()
                  );
                  return (
                    <div
                      key={cr.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <Link
                        href={`/entrenador/${c.id}`}
                        className="group flex items-center gap-3"
                      >
                        <PlayerAvatar
                          photoUrl={c.photoUrl}
                          name={c.name}
                          teamShort={c.teamShort}
                          teamLogoUrl={c.teamLogoUrl}
                          teamName={c.teamName}
                          size="sm"
                          showCrest
                        />
                        <div>
                          <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                            {c.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {c.teamName} · Propiedad de {owner.teamName} ({owner.username})
                          </p>
                        </div>
                      </Link>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {formatEuros(c.marketValue)}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleCoachWatchlist(c.id)}
                          title={watched ? "Quitar de Watchlist" : "Añadir a Watchlist"}
                          className={`rounded border p-1 ${
                            watched
                              ? "border-amber-300 bg-amber-50 text-amber-700"
                              : "border-slate-200 text-slate-400 hover:text-slate-700"
                          }`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            setCoachClauseTarget({ coach: c, rosterEntry: cr, owner })
                          }
                          className={`inline-flex items-center gap-1 rounded px-3 py-1 text-xs font-semibold ${
                            locked
                              ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400"
                              : "bg-[#DC2626] text-white hover:bg-red-700"
                          }`}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Clausulazo
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: BUSCADOR GLOBAL DE CUALQUIER JUGADOR DE LA LIGA */}
      {tab === "search" && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-3.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar a cualquier jugador de La Liga 26/27 o club..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#14532D] focus:outline-none"
              />
            </div>

            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value as Position | "ALL")}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="ALL">Todas las posiciones</option>
              <option value="GK">POR</option>
              <option value="DEF">DEF</option>
              <option value="MID">MED</option>
              <option value="FWD">DEL</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "free" | "owned" | "market")
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">Todos ({state.players.length})</option>
              <option value="free">Agentes libres</option>
              <option value="market">En el mercado hoy</option>
              <option value="owned">En plantilla de mánagers</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Pos</th>
                  <th className="px-4 py-2.5">Jugador</th>
                  <th className="px-3 py-2.5">Situación</th>
                  <th className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => toggleSort("media")}
                      title="Media ponderada (60% temporada + 40% forma reciente)"
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "media" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Media
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("total")}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "total" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Total
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("value")}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        sortKey === "value" ? "text-[#14532D]" : ""
                      }`}
                    >
                      Valor
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allLeaguePlayers.slice(0, 60).map((p) => {
                  const entry = rosterByPlayerId.get(p.id);
                  const owner = entry ? profileMap.get(entry.userId) : null;
                  const inMarket = marketListingSet.has(p.id);
                  const isRival = Boolean(owner && owner.id !== activeUser.id);
                  const locked = entry ? isClauseLocked(entry, state.simulatedDate) : false;
                  const watched = watchlistSet.has(p.id);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <PositionBadge position={p.position} compact />
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/jugador/${p.id}`} className="group flex items-center gap-2.5">
                          <PlayerAvatar
                            photoUrl={p.photoUrl}
                            name={p.name}
                            teamShort={p.teamShort}
                            teamLogoUrl={p.teamLogoUrl}
                            size="sm"
                          />
                          <div>
                            <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                              {p.name}
                            </p>
                            <div className="flex items-center gap-1 text-[11px] text-slate-500">
                              <TeamCrest teamShort={p.teamShort} logoUrl={p.teamLogoUrl} size={14} />
                              <span>{p.teamName}</span>
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        {inMarket ? (
                          <button
                            type="button"
                            onClick={() => setTab("free")}
                            className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
                          >
                            En el mercado hoy
                          </button>
                        ) : owner ? (
                          <Link
                            href={owner.id === activeUser.id ? "/equipo" : `/club/${owner.id}`}
                            className="font-medium text-slate-800 hover:text-[#14532D] hover:underline"
                          >
                            {owner.teamName}
                          </Link>
                        ) : (
                          <span className="text-slate-500">Agente libre</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <PointsPill points={getWeightedAvg(p)} size="sm" />
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700 tabular-nums">
                        {p.totalPoints}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatEuros(p.marketValue)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleWatchlist(p.id)}
                            title={watched ? "Quitar de Watchlist" : "Añadir a Watchlist"}
                            className={`rounded border p-1 ${
                              watched
                                ? "border-amber-300 bg-amber-50 text-amber-700"
                                : "border-slate-200 text-slate-400 hover:text-slate-700"
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {isRival && entry && owner && !locked && (
                            <button
                              type="button"
                              onClick={() =>
                                setClauseTarget({ player: p, rosterEntry: entry, owner })
                              }
                              className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                            >
                              <ShieldAlert className="h-3 w-3" />
                              Clausulazo
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: WATCHLIST (JUGADORES ARRIBA + ENTRENADORES APARTADOS DEBAJO) */}
      {tab === "watchlist" && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-amber-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Jugadores en Watchlist ({myWatchlist.length})
                </h2>
              </div>
            </div>

            {myWatchlist.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No sigues a ningún jugador todavía.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-2.5">Pos</th>
                      <th className="px-4 py-2.5">Jugador</th>
                      <th className="px-3 py-2.5">Situación Actual</th>
                      <th className="px-3 py-2.5 text-center">Últ. J</th>
                      <th className="px-3 py-2.5 text-right">Valor</th>
                      <th className="px-4 py-2.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myWatchlist.map((pid) => {
                      const p = playerMap.get(pid);
                      if (!p) return null;
                      const entry = rosterByPlayerId.get(p.id);
                      const owner = entry ? profileMap.get(entry.userId) : null;
                      const inMarket = marketListingSet.has(p.id);
                      const diff = p.marketValue - p.previousMarketValue;
                      const isRival = Boolean(owner && owner.id !== activeUser.id);
                      const locked = entry ? isClauseLocked(entry, state.simulatedDate) : false;

                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <PositionBadge position={p.position} compact />
                          </td>
                          <td className="px-4 py-2.5">
                            <Link href={`/jugador/${p.id}`} className="group flex items-center gap-2.5">
                              <PlayerAvatar
                                photoUrl={p.photoUrl}
                                name={p.name}
                                teamShort={p.teamShort}
                                teamLogoUrl={p.teamLogoUrl}
                                size="sm"
                              />
                              <div>
                                <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                                  {p.name}
                                </p>
                                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                                  <TeamCrest teamShort={p.teamShort} logoUrl={p.teamLogoUrl} size={14} />
                                  <span>{p.teamName}</span>
                                </div>
                              </div>
                            </Link>
                          </td>
                          <td className="px-3 py-2.5">
                            {inMarket ? (
                              <button
                                type="button"
                                onClick={() => setTab("free")}
                                className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
                              >
                                En el mercado hoy
                              </button>
                            ) : owner ? (
                              <Link
                                href={owner.id === activeUser.id ? "/equipo" : `/club/${owner.id}`}
                                className="font-medium text-slate-800 hover:underline"
                              >
                                {owner.teamName}
                              </Link>
                            ) : (
                              <span className="text-slate-500">Agente libre</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <PointsPill points={p.lastPoints} size="sm" />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            <p className="font-semibold text-slate-900">{formatEuros(p.marketValue)}</p>
                            {diff !== 0 && (
                              <p
                                className={`inline-flex items-center text-[10px] font-medium ${
                                  diff > 0 ? "text-emerald-700" : "text-red-600"
                                }`}
                              >
                                {diff > 0 ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownRight className="h-3 w-3" />
                                )}
                                {formatEuros(Math.abs(diff))}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {isRival && entry && owner && !locked && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setClauseTarget({ player: p, rosterEntry: entry, owner })
                                  }
                                  className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                >
                                  <ShieldAlert className="h-3 w-3" />
                                  Clausulazo
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleWatchlist(p.id)}
                                className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                              >
                                Quitar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Entrenadores en Watchlist (apartados debajo) */}
          {state.settings.coachesEnabled && (
            <section className="rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-slate-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Entrenadores en Watchlist ({myCoachWatchlist.length})
                  </h2>
                </div>
              </div>

              {myCoachWatchlist.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No sigues a ningún entrenador todavía.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myCoachWatchlist.map((cid) => {
                    const c = coachMap.get(cid);
                    if (!c) return null;
                    const entry = state.coachRosters.find((cr) => cr.coachId === c.id);
                    const owner = entry ? profileMap.get(entry.userId) : null;
                    const inMarket = state.coachMarketIds.includes(c.id);
                    const isRival = Boolean(owner && owner.id !== activeUser.id);
                    return (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50"
                      >
                        <Link
                          href={`/entrenador/${c.id}`}
                          className="group flex items-center gap-3"
                        >
                          <PlayerAvatar
                            photoUrl={c.photoUrl}
                            name={c.name}
                            teamShort={c.teamShort}
                            teamLogoUrl={c.teamLogoUrl}
                            teamName={c.teamName}
                            size="sm"
                            showCrest
                          />
                          <div>
                            <p className="font-semibold text-slate-900 group-hover:text-[#14532D] group-hover:underline">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {c.teamName} ·{" "}
                              {inMarket
                                ? "En el mercado hoy"
                                : owner
                                ? `Propiedad de ${owner.teamName}`
                                : "Agente libre"}
                            </p>
                          </div>
                        </Link>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {formatEuros(c.marketValue)}
                          </span>
                          {isRival && entry && owner && (
                            <button
                              type="button"
                              onClick={() =>
                                setCoachClauseTarget({ coach: c, rosterEntry: entry, owner })
                              }
                              className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                            >
                              <ShieldAlert className="h-3 w-3" />
                              Clausulazo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleCoachWatchlist(c.id)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {clauseTarget && (
        <ClausulazoModal
          player={clauseTarget.player}
          rosterEntry={clauseTarget.rosterEntry}
          owner={clauseTarget.owner}
          onClose={() => setClauseTarget(null)}
        />
      )}

      {coachClauseTarget && (
        <CoachClausulazoModal
          coach={coachClauseTarget.coach}
          rosterEntry={coachClauseTarget.rosterEntry}
          owner={coachClauseTarget.owner}
          onClose={() => setCoachClauseTarget(null)}
        />
      )}
    </div>
  );
}
