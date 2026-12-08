"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  FastForward,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Swords,
  Trash2,
} from "lucide-react";
import { useLeague } from "@/store/league-store";
import { LeagueSettings } from "@/lib/types";
import { DEFAULT_LEAGUE_SETTINGS } from "@/lib/rules";
import { LeagueSettingsForm } from "@/components/settings/league-settings-form";
import {
  adminRunDailyMarketAction,
  adminRunPostMatchdayAction,
  adminRunPreMatchdayAction,
  generateLeagueCalendarAction,
} from "@/app/actions/matchday";
import { deleteRealLeagueAction } from "@/app/actions/leagues";

export default function ConfiguracionLigaPage() {
  const router = useRouter();
  const { state, mode, activeUser, updateLeagueSettings, refreshFromSupabase } = useLeague();
  const [draft, setDraft] = useState<LeagueSettings>(state.settings);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingLeague, setDeletingLeague] = useState(false);

  useEffect(() => {
    setDraft(state.settings);
  }, [state.id, state.settings]);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(state.settings);
  const isAdmin = activeUser.isAdmin;

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-8 text-center space-y-3">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-base font-bold text-slate-900">Acceso exclusivo del creador</h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          Solo el creador/administrador de <strong>{state.name}</strong> tiene acceso a la
          configuración de la liga.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex rounded-md bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
          >
            Volver al Inicio
          </Link>
        </div>
      </div>
    );
  }

  const handleSave = () => {
    const res = updateLeagueSettings(draft);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(state.inviteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRunAdminJob = async (
    jobKey: string,
    fn: (leagueId: string) => Promise<{ ok: boolean; message: string }>
  ) => {
    setRunningJob(jobKey);
    setFeedback(null);
    try {
      const res = await fn(state.id);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        await refreshFromSupabase(state.id);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "Error ejecutando proceso.",
      });
    } finally {
      setRunningJob(null);
    }
  };

  const handleDeleteLeague = async () => {
    setDeletingLeague(true);
    setFeedback(null);
    try {
      const res = await deleteRealLeagueAction(state.id);
      if (!res.ok) {
        setFeedback({ ok: false, text: res.message });
        return;
      }
      await refreshFromSupabase();
      router.push("/ligas");
      router.refresh();
    } finally {
      setDeletingLeague(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Ajustes del Creador · {state.profiles.length} Participantes
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Configuración — {state.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              Código de invitación:{" "}
              <strong className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-slate-900">
                {state.inviteCode}
              </strong>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 text-[#14532D] hover:underline"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_LEAGUE_SETTINGS })}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Por defecto
          </button>
          <button
            type="button"
            disabled={!isDirty}
            onClick={handleSave}
            className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold ${
              isDirty
                ? "bg-[#14532D] text-white hover:bg-[#1B4332]"
                : "cursor-not-allowed bg-slate-200 text-slate-500"
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            Guardar cambios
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

      <LeagueSettingsForm
        settings={draft}
        numParticipants={state.profiles.length}
        startRound={state.createdAtRound}
        onChange={setDraft}
      />

      {mode === "supabase" && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CalendarClock className="h-4 w-4 text-[#14532D]" />
                Motor 1v1 y Procesos Automáticos (Cron)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                En producción Vercel Cron ejecuta estos 3 procesos automáticamente. Como administrador
                puedes lanzarlos manualmente para tu liga en Supabase.
              </p>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
              Jornada {state.currentRound}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              disabled={runningJob !== null}
              onClick={() => handleRunAdminJob("calendar", generateLeagueCalendarAction)}
              className="flex flex-col items-start gap-1 rounded-md border border-slate-200 bg-slate-50 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Swords className="h-3.5 w-3.5 text-[#14532D]" />
                {runningJob === "calendar" ? "Generando..." : "Generar Cruces 1v1"}
              </span>
              <span className="text-[11px] text-slate-500">
                Crea los emparejamientos Round-Robin de la jornada actual.
              </span>
            </button>

            <button
              type="button"
              disabled={runningJob !== null}
              onClick={() => handleRunAdminJob("market", adminRunDailyMarketAction)}
              className="flex flex-col items-start gap-1 rounded-md border border-slate-200 bg-slate-50 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <RefreshCw className="h-3.5 w-3.5 text-slate-700" />
                {runningJob === "market" ? "Resolviendo..." : "Mercado 06:00 AM"}
              </span>
              <span className="text-[11px] text-slate-500">
                Resuelve pujas ocultas, caduca ofertas 24h y renueva el mercado.
              </span>
            </button>

            <button
              type="button"
              disabled={runningJob !== null}
              onClick={() => handleRunAdminJob("pre", adminRunPreMatchdayAction)}
              className="flex flex-col items-start gap-1 rounded-md border border-slate-200 bg-slate-50 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Play className="h-3.5 w-3.5 text-[#14532D]" />
                {runningJob === "pre" ? "Congelando..." : "Inicio Jornada"}
              </span>
              <span className="text-[11px] text-slate-500">
                Congela alineaciones, detecta saldo negativo (0 pts) y pasa a En juego.
              </span>
            </button>

            <button
              type="button"
              disabled={runningJob !== null}
              onClick={() => handleRunAdminJob("post", adminRunPostMatchdayAction)}
              className="flex flex-col items-start gap-1 rounded-md border border-[#14532D] bg-emerald-50/60 p-3 text-left transition-colors hover:bg-emerald-50 disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D]">
                <FastForward className="h-3.5 w-3.5" />
                {runningJob === "post" ? "Liquidando..." : "Fin Jornada (Notas + 1v1)"}
              </span>
              <span className="text-[11px] text-emerald-900/80">
                Calcula notas, liquida 1v1, abona primas y actualiza valores ±15%.
              </span>
            </button>
          </div>
        </section>
      )}

      {mode === "supabase" && (
        <section className="rounded-lg border border-red-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-red-700">
                <AlertTriangle className="h-4 w-4" />
                Zona de Peligro — Eliminar Liga
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Esta acción borra permanentemente <strong>{state.name}</strong>, todas las
                plantillas, pujas, ofertas, jornadas y clasificación. No se puede deshacer.
              </p>
            </div>
            {!confirmDeleteOpen && (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(true);
                  setDeleteConfirmText("");
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar liga
              </button>
            )}
          </div>

          {confirmDeleteOpen && (
            <div className="rounded-md border border-red-200 bg-red-50/70 p-4 space-y-3 text-xs">
              <p className="font-medium text-red-900">
                Para confirmar, escribe el nombre exacto de la liga:{" "}
                <strong className="font-mono">{state.name}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={state.name}
                  className="min-w-[220px] flex-1 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-red-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    deletingLeague ||
                    deleteConfirmText.trim().toLowerCase() !== state.name.trim().toLowerCase()
                  }
                  onClick={handleDeleteLeague}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deletingLeague ? "Eliminando..." : "Confirmar eliminación"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
