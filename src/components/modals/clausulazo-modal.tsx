"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, ShieldAlert, X } from "lucide-react";
import { Player, Profile, RosterEntry } from "@/lib/types";
import { useLeague } from "@/store/league-store";
import {
  calculateClauseCommission,
  calculateSellerCompensation,
  isClauseLocked,
} from "@/lib/rules";
import { formatEuros, formatShortDate } from "@/lib/format";
import { PositionBadge } from "@/components/ui/position-badge";

interface ClausulazoModalProps {
  player: Player;
  rosterEntry: RosterEntry;
  owner: Profile;
  onClose: () => void;
}

export function ClausulazoModal({
  player,
  rosterEntry,
  owner,
  onClose,
}: ClausulazoModalProps) {
  const { state, activeUser, attemptClausulazo } = useLeague();
  const defaultBid = Math.round((player.marketValue * 1.3) / 100_000) * 100_000;
  const [bidMillions, setBidMillions] = useState<string>((defaultBid / 1_000_000).toFixed(2));
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    outcome?: "executed" | "offer";
    message: string;
  } | null>(null);

  const locked = isClauseLocked(rosterEntry, state.simulatedDate);
  const parsedBid = Math.max(0, Math.round(parseFloat(bidMillions.replace(",", ".")) * 1_000_000) || 0);
  const commPct = (state.settings.clauseCommissionRate * 100).toFixed(1).replace(/\.0$/, "");
  const compPct = (state.settings.sellerCompensationRate * 100).toFixed(1).replace(/\.0$/, "");
  const commission = calculateClauseCommission(parsedBid, state.settings.clauseCommissionRate);
  const sellerComp = calculateSellerCompensation(
    parsedBid,
    player.marketValue,
    state.settings.sellerCompensationRate
  );
  const totalIfHit = parsedBid + commission;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await attemptClausulazo(player.id, parsedBid);
      setResult(res);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-600" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-slate-900">
              Clausulazo a ciegas
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center gap-3">
              <PositionBadge position={player.position} />
              <div>
                <p className="text-sm font-semibold text-slate-900">{player.name}</p>
                <p className="text-xs text-slate-500">
                  {player.teamName} · Propiedad de{" "}
                  <span className="font-medium text-slate-700">{owner.username}</span> ({owner.teamName})
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Valor</p>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">
                {formatEuros(player.marketValue)}
              </p>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Cláusula secreta del rival</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <Lock className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.75} />
                Oculta (solo visible para el dueño)
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Comisión por tanteo: <strong className="text-slate-700">{commPct}%</strong> sobre tu
              puja. Si igualas o superas la cláusula, traspaso inmediato (bloqueo{" "}
              {state.settings.clauseLockDays} días). Si no llegas, el propietario recibe{" "}
              <strong className="text-slate-700">{compPct}%</strong> ({formatEuros(sellerComp)}) de
              compensación y tu puja queda como{" "}
              <strong className="text-slate-700">Oferta Formal 24h</strong> (en privado).
            </p>
          </div>

          {locked ? (
            <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
              <div>
                <p className="font-semibold">Jugador protegido contra clausulazo</p>
                <p className="mt-0.5 text-amber-800">
                  {rosterEntry.isPlayoffProtected
                    ? "Blindado con Candado de Inmunidad de Playoffs."
                    : `Bloqueado hasta ${formatShortDate(rosterEntry.clauseLockedUntil!)}.`}
                </p>
              </div>
            </div>
          ) : result ? (
            <div
              className={`rounded-md border p-4 text-xs ${
                result.outcome === "executed"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : result.outcome === "offer"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-red-200 bg-red-50 text-red-900"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {result.outcome === "executed" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" strokeWidth={1.75} />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
                )}
                <div className="space-y-2">
                  <p className="font-semibold">
                    {result.outcome === "executed"
                      ? "Traspaso completado"
                      : result.outcome === "offer"
                      ? "Tanteo fallido — Oferta Formal enviada"
                      : "Operación no permitida"}
                  </p>
                  <p className="leading-relaxed">{result.message}</p>
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Entendido
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Tu puja a ciegas (en millones de €)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={bidMillions}
                    onChange={(e) => setBidMillions(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums focus:border-[#14532D] focus:outline-none"
                    required
                  />
                  <span className="text-xs font-medium text-slate-500">M€</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1.25, 1.35, 1.5, 1.75].map((mult) => {
                    const val = Math.round((player.marketValue * mult) / 100_000) * 100_000;
                    return (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setBidMillions((val / 1_000_000).toFixed(2))}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 tabular-nums"
                      >
                        {mult}x ({formatEuros(val)})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Puja introducida</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatEuros(parsedBid)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Comisión de tanteo ({commPct}%)</span>
                  <span className="font-semibold text-red-600 tabular-nums">-{formatEuros(commission)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5">
                  <span className="font-medium text-slate-700">Coste total si aciertas</span>
                  <span className="font-bold text-slate-900 tabular-nums">{formatEuros(totalIfHit)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>Tu saldo actual</span>
                  <span className={`font-semibold tabular-nums ${activeUser.budget < 0 ? "text-red-600" : "text-slate-700"}`}>
                    {formatEuros(activeUser.budget)}
                  </span>
                </div>
              </div>

              {activeUser.budget - totalIfHit < 0 && (
                <p className="text-[11px] text-amber-700">
                  Aviso: si se ejecuta el clausulazo quedarás en saldo negativo (0 pts la próxima jornada si no vendes antes).
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {submitting ? "Comprobando cláusula..." : "Intentar Clausulazo"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
