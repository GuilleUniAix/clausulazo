"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Database,
  Lock,
  RefreshCw,
  Save,
  Search,
  Shield,
  Users,
  Wrench,
} from "lucide-react";
import {
  AdminCoachRow,
  AdminLeagueOverview,
  AdminPlayerRow,
  adminBulkResetNoPhotoPlayersAction,
  adminUpdateCoachAction,
  adminUpdateMemberBudgetAction,
  adminUpdatePlayerAction,
  loadAdminDbDataAction,
} from "@/app/actions/admin-db";
import { Position } from "@/lib/types";
import { formatEuros } from "@/lib/format";

export default function AdminBdPage() {
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [tab, setTab] = useState<"players" | "coaches" | "leagues">("players");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [teams, setTeams] = useState<{ id: number; name: string; shortCode: string }[]>([]);
  const [players, setPlayers] = useState<AdminPlayerRow[]>([]);
  const [coaches, setCoaches] = useState<AdminCoachRow[]>([]);
  const [leagues, setLeagues] = useState<AdminLeagueOverview[]>([]);

  // Filtros de jugadores
  const [search, setSearch] = useState("");
  const [clubFilter, setClubFilter] = useState<string>("ALL");
  const [posFilter, setPosFilter] = useState<Position | "ALL">("ALL");
  const [onlyNoPhoto, setOnlyNoPhoto] = useState(false);
  const [onlyManual, setOnlyManual] = useState(false);

  // Borradores editables
  const [playerDrafts, setPlayerDrafts] = useState<
    Record<
      string,
      {
        pos: Position;
        valMillions: string;
        status: "available" | "doubt" | "injured";
        totalPoints: string;
        lastPoints: string;
        photoUrl: string;
      }
    >
  >({});
  const [coachDrafts, setCoachDrafts] = useState<
    Record<string, { valMillions: string; photoUrl: string }>
  >({});
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadAdminDbDataAction();
      if (!res.ok) {
        setAuthError(res.error ?? "Acceso denegado.");
        return;
      }
      setAuthError(null);
      setTeams(res.teams);
      setPlayers(res.players);
      setCoaches(res.coaches);
      setLeagues(res.leagues);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (clubFilter !== "ALL" && p.teamShort !== clubFilter) return false;
      const effPos = p.manualPosition ?? p.position;
      if (posFilter !== "ALL" && effPos !== posFilter) return false;
      if (onlyNoPhoto && p.photoUrl) return false;
      if (onlyManual && p.manualMarketValue === null && p.manualPosition === null) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.shortName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [players, search, clubFilter, posFilter, onlyNoPhoto, onlyManual]);

  const getPlayerDraft = (p: AdminPlayerRow) => {
    if (playerDrafts[p.id]) return playerDrafts[p.id];
    const effVal = p.manualMarketValue ?? p.marketValue;
    return {
      pos: p.manualPosition ?? p.position,
      valMillions: (effVal / 1_000_000).toFixed(2),
      status: p.status,
      totalPoints: String(p.totalPoints),
      lastPoints: String(p.lastPoints),
      photoUrl: p.photoUrl ?? "",
    };
  };

  const patchPlayerDraft = (
    p: AdminPlayerRow,
    partial: Partial<ReturnType<typeof getPlayerDraft>>
  ) => {
    setPlayerDrafts((prev) => ({
      ...prev,
      [p.id]: { ...getPlayerDraft(p), ...partial },
    }));
  };

  const handleSavePlayer = async (p: AdminPlayerRow) => {
    const d = getPlayerDraft(p);
    const valEuros = Math.max(
      500_000,
      Math.round((parseFloat(d.valMillions.replace(",", ".")) || 0.5) * 1_000_000)
    );
    setSavingId(p.id);
    setFeedback(null);
    try {
      const res = await adminUpdatePlayerAction({
        id: p.id,
        manualPosition: d.pos !== p.position ? d.pos : p.manualPosition,
        manualMarketValue: valEuros,
        marketValue: valEuros,
        status: d.status,
        totalPoints: parseInt(d.totalPoints, 10) || 0,
        lastPoints: parseInt(d.lastPoints, 10) || 0,
        photoUrl: d.photoUrl || null,
      });
      setFeedback({ ok: res.ok, text: `${p.shortName}: ${res.message}` });
      if (res.ok) {
        setPlayers((prev) =>
          prev.map((item) =>
            item.id === p.id
              ? {
                  ...item,
                  manualPosition: d.pos,
                  manualMarketValue: valEuros,
                  marketValue: valEuros,
                  status: d.status,
                  totalPoints: parseInt(d.totalPoints, 10) || 0,
                  lastPoints: parseInt(d.lastPoints, 10) || 0,
                  photoUrl: d.photoUrl || null,
                }
              : item
          )
        );
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkNoPhoto = async () => {
    setSavingId("bulk");
    setFeedback(null);
    try {
      const res = await adminBulkResetNoPhotoPlayersAction(500_000);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) await loadAll();
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveCoach = async (c: AdminCoachRow) => {
    const d = coachDrafts[c.id] ?? {
      valMillions: ((c.manualMarketValue ?? c.marketValue) / 1_000_000).toFixed(2),
      photoUrl: c.photoUrl ?? "",
    };
    const valEuros = Math.max(
      500_000,
      Math.round((parseFloat(d.valMillions.replace(",", ".")) || 1) * 1_000_000)
    );
    setSavingId(c.id);
    setFeedback(null);
    try {
      const res = await adminUpdateCoachAction({
        id: c.id,
        marketValue: valEuros,
        photoUrl: d.photoUrl || null,
      });
      setFeedback({ ok: res.ok, text: `${c.name}: ${res.message}` });
      if (res.ok) await loadAll();
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveBudget = async (memberId: string, currentBudget: number) => {
    const raw = budgetDrafts[memberId] ?? (currentBudget / 1_000_000).toFixed(2);
    const euros = Math.round((parseFloat(raw.replace(",", ".")) || 0) * 1_000_000);
    setSavingId(memberId);
    setFeedback(null);
    try {
      const res = await adminUpdateMemberBudgetAction(memberId, euros);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) await loadAll();
    } finally {
      setSavingId(null);
    }
  };

  if (authError) {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-8 text-center space-y-3">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-base font-bold text-slate-900">Panel Admin BD restringido</h1>
        <p className="text-xs text-slate-600">{authError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#14532D]">
            <Database className="h-3.5 w-3.5" />
            Herramienta Interna · Acceso Directo a Supabase
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Admin BD — Editor Global de Datos
          </h1>
          <p className="text-xs text-slate-500">
            Modifica valores de mercado (con protección anti-Cron), posiciones, estados, fotos,
            entrenadores y saldos directamente en PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab("players")}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                tab === "players" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Jugadores ({players.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("coaches")}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                tab === "coaches" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Entrenadores ({coaches.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("leagues")}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                tab === "leagues" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Ligas y Saldos ({leagues.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Recargar
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {loading && players.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Cargando tablas de Supabase...
        </div>
      ) : tab === "players" ? (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[210px]">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar jugador..."
                  className="w-full rounded border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#14532D] focus:outline-none"
                />
              </div>

              <select
                value={clubFilter}
                onChange={(e) => setClubFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="ALL">Todos los clubes (20)</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.shortCode}>
                    {t.name} ({t.shortCode})
                  </option>
                ))}
              </select>

              <select
                value={posFilter}
                onChange={(e) => setPosFilter(e.target.value as Position | "ALL")}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="ALL">Todas pos.</option>
                <option value="GK">POR</option>
                <option value="DEF">DEF</option>
                <option value="MID">MED</option>
                <option value="FWD">DEL</option>
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyNoPhoto}
                  onChange={(e) => setOnlyNoPhoto(e.target.checked)}
                />
                Sin foto (canteranos)
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyManual}
                  onChange={(e) => setOnlyManual(e.target.checked)}
                />
                Editados manualmente
              </label>
            </div>

            <button
              type="button"
              disabled={savingId !== null}
              onClick={handleBulkNoPhoto}
              className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
              <Wrench className="h-3.5 w-3.5" />
              Bajar todos los sin foto a 500k€
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5">Jugador / Club</th>
                  <th className="px-2 py-2.5">Posición</th>
                  <th className="px-2 py-2.5">Valor (M€)</th>
                  <th className="px-2 py-2.5">Estado</th>
                  <th className="px-2 py-2.5">Pts Tot</th>
                  <th className="px-2 py-2.5">Últ. J</th>
                  <th className="px-2 py-2.5">Foto URL</th>
                  <th className="px-3 py-2.5 text-right">Guardar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPlayers.slice(0, 80).map((p) => {
                  const d = getPlayerDraft(p);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {p.teamName} ({p.teamShort}) · Actual: {formatEuros(p.marketValue)}
                          {p.manualMarketValue !== null && (
                            <span className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-900">
                              Manual
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={d.pos}
                          onChange={(e) => patchPlayerDraft(p, { pos: e.target.value as Position })}
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs font-semibold"
                        >
                          <option value="GK">POR</option>
                          <option value="DEF">DEF</option>
                          <option value="MID">MED</option>
                          <option value="FWD">DEL</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.1"
                          min="0.5"
                          value={d.valMillions}
                          onChange={(e) => patchPlayerDraft(p, { valMillions: e.target.value })}
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-right text-xs font-bold tabular-nums focus:border-[#14532D] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={d.status}
                          onChange={(e) =>
                            patchPlayerDraft(p, {
                              status: e.target.value as "available" | "doubt" | "injured",
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          <option value="available">Disp.</option>
                          <option value="doubt">Duda</option>
                          <option value="injured">Lesión</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          value={d.totalPoints}
                          onChange={(e) => patchPlayerDraft(p, { totalPoints: e.target.value })}
                          className="w-16 rounded border border-slate-300 px-2 py-1 text-right text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          value={d.lastPoints}
                          onChange={(e) => patchPlayerDraft(p, { lastPoints: e.target.value })}
                          className="w-14 rounded border border-slate-300 px-2 py-1 text-right text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={d.photoUrl}
                          onChange={(e) => patchPlayerDraft(p, { photoUrl: e.target.value })}
                          placeholder="Sin foto"
                          className="w-36 rounded border border-slate-300 px-2 py-1 text-[11px]"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={savingId === p.id}
                          onClick={() => void handleSavePlayer(p)}
                          className="inline-flex items-center gap-1 rounded bg-[#14532D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1B4332] disabled:opacity-60"
                        >
                          <Save className="h-3 w-3" />
                          {savingId === p.id ? "..." : "Guardar"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredPlayers.length > 80 && (
            <p className="border-t border-slate-200 px-4 py-2.5 text-center text-[11px] text-slate-500">
              Mostrando los primeros 80 de {filteredPlayers.length} resultados. Usa el buscador o
              filtra por club para encontrar cualquier jugador al instante.
            </p>
          )}
        </section>
      ) : tab === "coaches" ? (
        <section className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2.5">Entrenador / Club</th>
                <th className="px-3 py-2.5">Valor (M€)</th>
                <th className="px-3 py-2.5">Foto URL</th>
                <th className="px-4 py-2.5 text-right">Guardar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {coaches.map((c) => {
                const d = coachDrafts[c.id] ?? {
                  valMillions: ((c.manualMarketValue ?? c.marketValue) / 1_000_000).toFixed(2),
                  photoUrl: c.photoUrl ?? "",
                };
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {c.teamName} ({c.teamShort})
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.1"
                        min="0.5"
                        value={d.valMillions}
                        onChange={(e) =>
                          setCoachDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...d, valMillions: e.target.value },
                          }))
                        }
                        className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-bold tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={d.photoUrl}
                        onChange={(e) =>
                          setCoachDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...d, photoUrl: e.target.value },
                          }))
                        }
                        className="w-72 rounded border border-slate-300 px-2 py-1 text-[11px]"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={savingId === c.id}
                        onClick={() => void handleSaveCoach(c)}
                        className="inline-flex items-center gap-1 rounded bg-[#14532D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1B4332]"
                      >
                        <Save className="h-3 w-3" />
                        Guardar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="space-y-4">
          {leagues.map((lg) => (
            <section key={lg.id} className="rounded-lg border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#14532D]" />
                  <h2 className="text-sm font-bold text-slate-900">{lg.name}</h2>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                    {lg.inviteCode}
                  </span>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  Jornada {lg.currentRound} · {lg.members.length} mánager(s)
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {lg.members.map((m) => {
                  const rawBudget = budgetDrafts[m.memberId] ?? (m.budget / 1_000_000).toFixed(2);
                  return (
                    <div
                      key={m.memberId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-slate-400" />
                        <div>
                          <p className="font-semibold text-slate-900">
                            {m.teamName}{" "}
                            <span className="font-normal text-slate-500">({m.username})</span>
                            {m.isAdmin && (
                              <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                                Admin
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {m.squadCount} jugadores · Saldo actual: {formatEuros(m.budget)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.5"
                          value={rawBudget}
                          onChange={(e) =>
                            setBudgetDrafts((prev) => ({ ...prev, [m.memberId]: e.target.value }))
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-bold tabular-nums"
                        />
                        <span className="text-[11px] text-slate-500">M€</span>
                        <button
                          type="button"
                          disabled={savingId === m.memberId}
                          onClick={() => void handleSaveBudget(m.memberId, m.budget)}
                          className="inline-flex items-center gap-1 rounded bg-[#14532D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1B4332]"
                        >
                          <Save className="h-3 w-3" />
                          Guardar saldo
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
