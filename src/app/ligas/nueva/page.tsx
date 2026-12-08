"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarCheck, PlusCircle, Sparkles } from "lucide-react";
import { useLeague } from "@/store/league-store";
import { LeagueSettings } from "@/lib/types";
import { DEFAULT_LEAGUE_SETTINGS } from "@/lib/rules";
import { LeagueSettingsForm } from "@/components/settings/league-settings-form";

export default function CrearLigaPage() {
  const router = useRouter();
  const { createLeague } = useLeague();

  const [name, setName] = useState("Nueva Liga Clausulazo");
  const [numParticipants, setNumParticipants] = useState(8);
  const [detectedRound, setDetectedRound] = useState(4); // Simula detección automática de jornada actual de La Liga
  const [settings, setSettings] = useState<LeagueSettings>({
    ...DEFAULT_LEAGUE_SETTINGS,
    captainMultipliers: { ...DEFAULT_LEAGUE_SETTINGS.captainMultipliers },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    createLeague({
      name: name.trim(),
      numParticipants,
      startRound: detectedRound,
      withHistory: false,
      settings,
    });
    router.push("/");
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Volver"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Asistente de Creación · Multi-Liga
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Crear Nueva Liga
            </h1>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-md bg-[#14532D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B4332]"
        >
          <PlusCircle className="h-4 w-4" />
          Crear Liga y Repartir Plantillas
        </button>
      </div>

      {/* Datos básicos + Detección automática de jornada */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="md:col-span-2">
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
              Participantes (Sandbox)
            </label>
            <select
              value={numParticipants}
              onChange={(e) => setNumParticipants(Number(e.target.value))}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums focus:border-[#14532D] focus:outline-none"
            >
              {[4, 5, 6, 7, 8, 9, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} mánagers
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bloque de detección automática de jornada */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#14532D]" />
            <div>
              <p className="font-semibold text-emerald-950">
                Detección automática de jornada de La Liga 2026/27
              </p>
              <p className="mt-0.5 text-emerald-900">
                La próxima jornada disponible detectada es la <strong>Jornada {detectedRound}</strong>.
                El calendario 1v1 y el inicio de los Playoffs se ajustarán automáticamente hasta la J38.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-emerald-900">Simular inicio en:</span>
            <select
              value={detectedRound}
              onChange={(e) => setDetectedRound(Number(e.target.value))}
              className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-950 tabular-nums"
            >
              {[1, 4, 10, 15, 20, 25].map((r) => (
                <option key={r} value={r}>
                  Jornada {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Sparkles className="h-4 w-4 text-amber-600" />
          <span>
            <strong>Reparto equilibrado:</strong> cada mánager recibirá 12 jugadores aleatorios con
            valor total ≤{" "}
            <strong className="tabular-nums">
              {(settings.initialBudgetTotal / 1_000_000).toFixed(0)} M€
            </strong>{" "}
            y la diferencia exacta en dinero en caja.
          </span>
        </div>
      </section>

      {/* Todos los módulos y parámetros configurables */}
      <LeagueSettingsForm
        settings={settings}
        numParticipants={numParticipants}
        startRound={detectedRound}
        onChange={setSettings}
      />

      <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-md bg-[#14532D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1B4332]"
        >
          <PlusCircle className="h-4 w-4" />
          Crear Liga y Repartir Plantillas
        </button>
      </div>
    </form>
  );
}
