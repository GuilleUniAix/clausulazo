"use client";

import React, { useState } from "react";
import { Activity, Check, Clock, ShieldAlert, X } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";

export default function ActividadPage() {
  const { state, activeUser, playerMap, coachMap, profileMap, respondToOffer } = useLeague();
  const [filterType, setFilterType] = useState<string>("all");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const incomingOffers = state.clauseOffers.filter((o) => o.toUserId === activeUser.id);
  const outgoingOffers = state.clauseOffers.filter((o) => o.fromUserId === activeUser.id);

  const filteredActivities = state.activities.filter(
    (a) => filterType === "all" || a.type === filterType
  );

  const statusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-amber-100 text-amber-900 border-amber-200";
      case "accepted":
        return "bg-emerald-100 text-emerald-900 border-emerald-200";
      case "executed_clause":
        return "bg-red-100 text-red-900 border-red-200";
      case "rejected":
        return "bg-slate-100 text-slate-600 border-slate-200";
      default:
        return "bg-slate-100 text-slate-500 border-slate-200";
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "pending":
        return "Pendiente (24h)";
      case "accepted":
        return "Aceptada";
      case "executed_clause":
        return "Clausulazo ejecutado";
      case "rejected":
        return "Rechazada";
      case "expired":
        return "Expirada";
      default:
        return status;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Negociaciones y Registro de Liga
        </p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
          Actividad y Ofertas
        </h1>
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

      {/* Ofertas recibidas y enviadas */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Ofertas Recibidas ({incomingOffers.length})
            </h2>
            <span className="text-[11px] text-slate-500">Privado · Solo visible para ti</span>
          </div>
          <div className="divide-y divide-slate-100">
            {incomingOffers.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Nadie ha tanteado tus jugadores todavía.
              </p>
            ) : (
              incomingOffers.map((offer) => {
                const isCoach = offer.targetType === "coach";
                const pl = isCoach ? null : playerMap.get(offer.playerId);
                const coach = isCoach ? coachMap.get(offer.playerId) : null;
                const from = profileMap.get(offer.fromUserId);
                if ((!pl && !coach) || !from) return null;
                const displayName = isCoach ? coach!.name : pl!.name;
                return (
                  <div key={offer.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isCoach ? (
                          <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            ENT
                          </span>
                        ) : (
                          <PositionBadge position={pl!.position} compact />
                        )}
                        <span className="text-xs font-semibold text-slate-900">{displayName}</span>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${statusBadge(
                          offer.status
                        )}`}
                      >
                        {statusLabel(offer.status)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        De <strong>{from.username}</strong> ({from.teamName})
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatEuros(offer.offerAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Expira: {formatShortDate(offer.expiresAt)}
                      </span>
                      <span className="tabular-nums">
                        Comisión pagada por rival: {formatEuros(offer.commissionPaid)}
                      </span>
                    </div>
                    {offer.status === "pending" && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const res = respondToOffer(offer.id, true);
                            setFeedback({ ok: res.ok, text: res.message });
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Aceptar traspaso
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = respondToOffer(offer.id, false);
                            setFeedback({ ok: res.ok, text: res.message });
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Mis Tanteos y Clausulazos ({outgoingOffers.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Privado · Los tanteos fallidos nunca salen en el historial público
              </p>
            </div>
            <ShieldAlert className="h-4 w-4 text-red-600" strokeWidth={1.75} />
          </div>
          <div className="divide-y divide-slate-100">
            {outgoingOffers.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Aún no has intentado ningún clausulazo con este mánager.
              </p>
            ) : (
              outgoingOffers.map((offer) => {
                const isCoach = offer.targetType === "coach";
                const pl = isCoach ? null : playerMap.get(offer.playerId);
                const coach = isCoach ? coachMap.get(offer.playerId) : null;
                const to = profileMap.get(offer.toUserId);
                if ((!pl && !coach) || !to) return null;
                const displayName = isCoach ? coach!.name : pl!.name;
                return (
                  <div key={offer.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {isCoach ? (
                          <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            ENT
                          </span>
                        ) : (
                          <PositionBadge position={pl!.position} compact />
                        )}
                        <span className="text-xs font-semibold text-slate-900">{displayName}</span>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${statusBadge(
                          offer.status
                        )}`}
                      >
                        {statusLabel(offer.status)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        A <strong>{to.username}</strong> ({to.teamName})
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatEuros(offer.offerAmount)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Comisión 5% abonada: {formatEuros(offer.commissionPaid)} ·{" "}
                      {formatShortDate(offer.createdAt)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Feed general de actividad */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Historial Completo de la Liga</h2>
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              { id: "all", label: "Todo" },
              { id: "clausulazo", label: "Clausulazos" },
              { id: "offer", label: "Ofertas" },
              { id: "market", label: "Mercado" },
              { id: "matchday", label: "Jornadas" },
              { id: "playoffs", label: "Playoffs" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterType(f.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  filterType === f.id
                    ? "bg-[#14532D] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredActivities.map((act) => (
            <div key={act.id} className="flex items-start justify-between gap-4 px-5 py-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">{act.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">{act.description}</p>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                {formatShortDate(act.timestamp)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
