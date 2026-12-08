"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, Check, Database, KeyRound, PlusCircle, Sparkles } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { LeagueSettings } from "@/lib/types";
import { DEFAULT_LEAGUE_SETTINGS } from "@/lib/rules";
import { LeagueSettingsForm } from "@/components/settings/league-settings-form";
import {
  AuthSessionSummary,
  createRealLeagueAction,
  getAuthSessionSummary,
  joinRealLeagueByCodeAction,
} from "@/app/actions/leagues";

export default function LigasHubPage() {
  const router = useRouter();
  const { activeLeagueId, mode, switchLeague, refreshFromSupabase } = useLeague();

  const [tab, setTab] = useState<"join" | "create">("join");
  const [inviteCode, setInviteCode] = useState("");
  const [joinTeamName, setJoinTeamName] = useState("");
  const [joinFeedback, setJoinFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [createFeedback, setCreateFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionSummary | null>(null);
  const [savingReal, setSavingReal] = useState(false);

  useEffect(() => {
    getAuthSessionSummary()
      .then((summary) => {
        setAuthSession(summary);
        if (summary.username) {
          setJoinTeamName((prev) => prev || `${summary.username} FC`);
          setCreateTeamName((prev) => prev || `${summary.username} FC`);
        }
      })
      .catch(() => {});
  }, []);

  // Estado del formulario de creación
  const [name, setName] = useState("");
  const [createTeamName, setCreateTeamName] = useState("");
  const [detectedRound, setDetectedRound] = useState<number>(16);
  const [detectedKickoff, setDetectedKickoff] = useState<string | null>(null);
  const [detectingRound, setDetectingRound] = useState(true);
  const [settings, setSettings] = useState<LeagueSettings>({
    ...DEFAULT_LEAGUE_SETTINGS,
    captainMultipliers: { ...DEFAULT_LEAGUE_SETTINGS.captainMultipliers },
  });

  // Detectar automáticamente la próxima jornada real de La Liga 2026/27
  useEffect(() => {
    fetch("/api/laliga")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && typeof data.nextRound === "number") {
          setDetectedRound(data.nextRound);
          setDetectedKickoff(data.nextKickoff ?? null);
        }
      })
      .catch(() => {})
      .finally(() => setDetectingRound(false));
  }, []);

  const realLeagues = authSession?.leagues ?? [];

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinFeedback(null);
    if (!authSession?.authenticated) {
      setJoinFeedback({
        ok: false,
        text: "Debes iniciar sesión para unirte a una liga.",
      });
      return;
    }

    setSavingReal(true);
    try {
      const realRes = await joinRealLeagueByCodeAction(
        inviteCode,
        joinTeamName.trim() || `${authSession.username ?? "Mi Club"} FC`
      );
      setJoinFeedback({ ok: realRes.ok, text: realRes.message });
      if (realRes.ok) {
        await refreshFromSupabase(realRes.leagueId);
        const updated = await getAuthSessionSummary();
        setAuthSession(updated);
        router.push("/");
      }
    } finally {
      setSavingReal(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFeedback(null);
    if (!name.trim()) return;
    if (!authSession?.authenticated) {
      setCreateFeedback({
        ok: false,
        text: "Debes iniciar sesión para crear una liga.",
      });
      return;
    }

    setSavingReal(true);
    try {
      const realRes = await createRealLeagueAction({
        name: name.trim(),
        teamName: createTeamName.trim() || `${authSession.username ?? "Mi Club"} FC`,
        startRound: detectedRound,
        settings,
      });
      if (!realRes.ok || !realRes.leagueId) {
        setCreateFeedback({ ok: false, text: realRes.message });
        return;
      }
      await refreshFromSupabase(realRes.leagueId);
      router.push("/");
    } finally {
      setSavingReal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Gestión Multi-Liga
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Unirse o Crear Liga
          </h1>
          <p className="text-xs text-slate-500">
            Únete con código de invitación, cambia entre tus ligas o crea una liga personalizada desde cero.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab("join")}
            className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold ${
              tab === "join" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Unirse / Mis Ligas ({realLeagues.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("create")}
            className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold ${
              tab === "create" ? "bg-[#14532D] text-white" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Crear Nueva Liga
          </button>
        </div>
      </div>

      {tab === "join" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Unirse por código */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#14532D]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Unirse con Código de Invitación
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Introduce el código que te ha compartido el administrador de la liga (formato{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">
                CLZ-XXXX
              </code>
              ). Recibirás automáticamente tu plantilla inicial equilibrada y tu saldo privado.
            </p>

            {joinFeedback && (
              <div
                className={`rounded-md border px-3.5 py-2.5 text-xs font-medium ${
                  joinFeedback.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-red-200 bg-red-50 text-red-900"
                }`}
              >
                {joinFeedback.text}
              </div>
            )}

            <form onSubmit={handleJoin} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Código de invitación
                </label>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Ej. CLZ-A1B2"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold uppercase tracking-wider text-slate-900 focus:border-[#14532D] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nombre de tu club
                </label>
                <input
                  type="text"
                  value={joinTeamName}
                  onChange={(e) => setJoinTeamName(e.target.value)}
                  placeholder="Ej. Atlético Norte FC"
                  maxLength={36}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#14532D] focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={savingReal}
                className="w-full rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332] disabled:opacity-60"
              >
                {savingReal ? "Uniéndose..." : "Unirse a la Liga"}
              </button>
            </form>
          </section>

          {/* Mis ligas reales en Supabase */}
          <div className="space-y-4 lg:col-span-7">
            {authSession?.authenticated ? (
              <section className="rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[#14532D]" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      Tus Ligas ({realLeagues.length})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("create")}
                    className="text-xs font-semibold text-[#14532D] hover:underline"
                  >
                    + Crear nueva liga
                  </button>
                </div>

                {realLeagues.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-800">
                      Aún no perteneces a ninguna liga
                    </p>
                    <p className="text-xs text-slate-500">
                      Introduce un código de invitación a la izquierda o crea tu propia liga para
                      empezar a jugar con tus amigos.
                    </p>
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setTab("create")}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Crear mi primera liga
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {realLeagues.map((rl) => {
                      const isCurrent = mode === "supabase" && rl.id === activeLeagueId;
                      return (
                        <div
                          key={rl.id}
                          className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs ${
                            isCurrent ? "bg-emerald-50/50" : ""
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-slate-900">{rl.name}</p>
                              {rl.isAdmin && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                                  Creador
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {rl.teamName} · {rl.memberCount} mánager(s) · Código{" "}
                              <span className="font-mono font-bold text-[#14532D]">
                                {rl.inviteCode}
                              </span>
                            </p>
                          </div>

                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1 rounded bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white">
                              <Check className="h-3.5 w-3.5" />
                              Activa
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                switchLeague(rl.id);
                                await refreshFromSupabase(rl.id);
                                router.push("/");
                              }}
                              className="rounded border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Entrar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs">
                <span className="text-slate-600">
                  Inicia sesión con tu cuenta para crear o unirte a ligas.
                </span>
                <Link
                  href="/login"
                  className="shrink-0 rounded bg-[#14532D] px-3 py-1.5 font-semibold text-white hover:bg-[#1B4332]"
                >
                  Iniciar sesión
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="space-y-6">
          {createFeedback && (
            <div
              className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
                createFeedback.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-red-200 bg-red-50 text-red-900"
              }`}
            >
              {createFeedback.text}
            </div>
          )}

          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nombre de la Liga
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Liga de los Colegas 26/27"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#14532D] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nombre de tu Club
                </label>
                <input
                  type="text"
                  required
                  maxLength={36}
                  value={createTeamName}
                  onChange={(e) => setCreateTeamName(e.target.value)}
                  placeholder="Ej. Real Clausulazo FC"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#14532D] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
              <div className="flex items-start gap-2.5">
                <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#14532D]" />
                <div>
                  <p className="font-semibold text-emerald-950">
                    Jornada de inicio automática (La Liga 2026/27)
                  </p>
                  <p className="mt-0.5 text-emerald-900">
                    {detectingRound ? (
                      "Detectando la próxima jornada oficial de La Liga..."
                    ) : (
                      <>
                        Esta liga arrancará en la{" "}
                        <strong className="tabular-nums">Jornada {detectedRound}</strong>
                        {detectedKickoff
                          ? ` (inicio: ${new Date(detectedKickoff).toLocaleDateString("es-ES", {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })})`
                          : ""}
                        . El calendario 1v1 y los Playoffs se ajustarán automáticamente hasta la J38.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded bg-[#14532D] px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                Jornada {detectedRound}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>
                <strong>Reparto equilibrado:</strong> 12 jugadores reales aleatorios con valor entre{" "}
                <strong>25 M€ y 35 M€</strong> + el resto hasta{" "}
                <strong className="tabular-nums">
                  {(settings.initialBudgetTotal / 1_000_000).toFixed(0)} M€
                </strong>{" "}
                en caja.
              </span>
            </div>
          </section>

          <LeagueSettingsForm
            settings={settings}
            numParticipants={8}
            startRound={detectedRound}
            onChange={setSettings}
          />

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="submit"
              disabled={savingReal}
              className="inline-flex items-center gap-2 rounded-md bg-[#14532D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B4332] disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4" />
              {savingReal ? "Creando liga en Supabase..." : "Crear Liga y Repartir Plantilla"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
