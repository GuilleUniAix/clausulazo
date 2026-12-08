"use client";

import React from "react";
import { Flag, Percent, Shield, Sliders, Trophy, Users } from "lucide-react";
import { LeagueSettings, Position } from "@/lib/types";
import { calculatePlayoffStructure, getMarketRefreshSchedule } from "@/lib/rules";
import { formatEuros } from "@/lib/format";

interface LeagueSettingsFormProps {
  settings: LeagueSettings;
  numParticipants: number;
  startRound?: number;
  readOnly?: boolean;
  onChange: (next: LeagueSettings) => void;
}

const MODULES: {
  key: keyof Pick<
    LeagueSettings,
    | "activeBenchEnabled"
    | "coachesEnabled"
    | "captainsEnabled"
    | "victoryBonusEnabled"
    | "allowNegativeMultipliers"
    | "allowDecimals"
    | "playoffsEnabled"
    | "playoffClausesEnabled"
  >;
  title: string;
  description: string;
}[] = [
  {
    key: "activeBenchEnabled",
    title: "Suplente Activo (80%)",
    description:
      "Permite elegir 1 jugador del banquillo que suma el 80% de su nota final. Si se desactiva, solo puntúa el 11 titular.",
  },
  {
    key: "coachesEnabled",
    title: "Módulo de Entrenadores (+20% sinergia)",
    description:
      "Los entrenadores salen al mercado, son clausulables a ciegas (máx. 1 por mánager) y dan +20% a tus jugadores de su mismo club real.",
  },
  {
    key: "captainsEnabled",
    title: "Capitanes por Posición",
    description:
      "Permite designar 1 capitán en tu 11 inicial con multiplicador según el riesgo de su demarcación (POR, DEF, MED, DEL).",
  },
  {
    key: "victoryBonusEnabled",
    title: "Bonus por Victoria Real (+20%)",
    description:
      "Los jugadores cuyo equipo real de La Liga gane su partido esa jornada reciben un +20% acumulable.",
  },
  {
    key: "allowNegativeMultipliers",
    title: "Multiplicadores en Puntos Negativos",
    description:
      "ON: los multiplicadores agrandan también las notas negativas (ej. -1 × 2 = -2). OFF: los negativos no se multiplican.",
  },
  {
    key: "allowDecimals",
    title: "Modo Decimales (vs. Enteros)",
    description:
      "ON: muestra marcadores con 1 decimal (ej. 64,8 pts) para reducir empates en 1v1. OFF: redondea al entero más cercano.",
  },
  {
    key: "playoffsEnabled",
    title: "Playoffs a Ida y Vuelta + Franquicias + Draft",
    description:
      "ON: fase final dinámica a doble partido con exentos (Byes), Franquicias y Draft. OFF: liga regular tradicional de 38 jornadas.",
  },
  {
    key: "playoffClausesEnabled",
    title: "Clausulazos tras la 1ª eliminatoria de Playoffs",
    description:
      "Las plantillas del Draft quedan blindadas durante la 1ª eliminatoria (solo mercado libre). Al terminar esa ronda, ON reactiva los clausulazos normales (respetando Candados) y OFF los mantiene cerrados.",
  },
];

export function LeagueSettingsForm({
  settings,
  numParticipants,
  startRound = 4,
  readOnly = false,
  onChange,
}: LeagueSettingsFormProps) {
  const playoffInfo = calculatePlayoffStructure(numParticipants, settings.playoffsEnabled);

  const patch = (partial: Partial<LeagueSettings>) => {
    if (readOnly) return;
    onChange({ ...settings, ...partial });
  };

  const patchCaptain = (pos: Position, value: number) => {
    if (readOnly) return;
    onChange({
      ...settings,
      captainMultipliers: {
        ...settings.captainMultipliers,
        [pos]: value,
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Módulos Activables (ON / OFF) */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <Sliders className="h-4 w-4 text-[#14532D]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Módulos y Mecánicas de Juego (ON / OFF)
            </h2>
            <p className="text-[11px] text-slate-500">
              Activa o desactiva cada mecánica de forma independiente para adaptar la dificultad de tu liga.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {MODULES.map((m) => {
            const checked = settings[m.key];
            return (
              <div
                key={m.key}
                className="flex items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">{m.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                    {m.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => patch({ [m.key]: !checked })}
                  aria-pressed={checked}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    checked
                      ? "border-[#14532D] bg-[#14532D]"
                      : "border-slate-300 bg-slate-200"
                  } ${readOnly ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      checked ? "translate-x-5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Previsualización automática de Playoffs Dinámicos */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          <Flag className="h-4 w-4 text-[#14532D]" />
          Calendario Automático (Detección de Jornada + Playoffs)
        </div>
        {playoffInfo.enabled ? (
          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Liga Regular 1v1</p>
              <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                J{startRound} → J{playoffInfo.regularSeasonEndRound} (
                {Math.max(0, playoffInfo.regularSeasonEndRound - startRound + 1)} jornadas)
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Playoffs a Ida y Vuelta</p>
              <p className="mt-0.5 font-bold text-[#14532D] tabular-nums">
                J{playoffInfo.startRound} → J38 ({playoffInfo.rounds} rondas ·{" "}
                {playoffInfo.totalMatchdays} jornadas)
              </p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">Exentos en 1ª Ronda (Byes)</p>
              <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                {playoffInfo.byesCount > 0
                  ? `${playoffInfo.byesCount} mejor(es) clasificado(s) exento(s)`
                  : "Cuadro exacto (sin exentos)"}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-600 tabular-nums">
            Formato Liga Regular Tradicional: de <strong>J{startRound}</strong> a{" "}
            <strong>J38</strong> ({38 - startRound + 1} jornadas). Gana el 1º clasificado.
          </p>
        )}
      </section>

      {/* 2. Cláusulas Privadas y Comisiones */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <Percent className="h-4 w-4 text-[#DC2626]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Cláusulas Privadas y Comisiones por Tanteo
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2 text-xs">
          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Comisión por tanteo fallido</label>
              <span className="font-bold text-[#DC2626] tabular-nums">
                {(settings.clauseCommissionRate * 100).toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              disabled={readOnly}
              value={settings.clauseCommissionRate * 100}
              onChange={(e) => patch({ clauseCommissionRate: Number(e.target.value) / 100 })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Porcentaje que pierde el comprador si falla el tanteo a ciegas (defecto: 2%, rango 0–10%).
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Compensación al vendedor</label>
              <span className="font-bold text-[#14532D] tabular-nums">
                {(settings.sellerCompensationRate * 100).toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              disabled={readOnly}
              value={settings.sellerCompensationRate * 100}
              onChange={(e) => patch({ sellerCompensationRate: Number(e.target.value) / 100 })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Porcentaje que recibe el propietario por la intrusión tras un tanteo fallido (defecto: 0,5%).
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Coste de subir cláusula (Ratio)</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.clauseRaiseCostRatio.toFixed(2).replace(".", ",")} € por cada 1 €
              </span>
            </div>
            <input
              type="range"
              min="0.25"
              max="1"
              step="0.05"
              disabled={readOnly}
              value={settings.clauseRaiseCostRatio}
              onChange={(e) => patch({ clauseRaiseCostRatio: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Defecto 0,50€ (ratio 1:2). Configurable de 0,25€ a 1,00€.
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Bloqueo tras clausulazo</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.clauseLockDays} días
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="14"
              step="1"
              disabled={readOnly}
              value={settings.clauseLockDays}
              onChange={(e) => patch({ clauseLockDays: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Días de inmunidad tras un fichaje o clausulazo (defecto: 7 días, rango 0–14).
            </p>
          </div>
        </div>
      </section>

      {/* 3. Economía, Plantilla y Alineación */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <Users className="h-4 w-4 text-[#14532D]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Economía, Plantilla y Límites de Alineación
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Presupuesto inicial total</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatEuros(settings.initialBudgetTotal)}
              </span>
            </div>
            <input
              type="range"
              min="20000000"
              max="100000000"
              step="5000000"
              disabled={readOnly}
              value={settings.initialBudgetTotal}
              onChange={(e) => patch({ initialBudgetTotal: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Plantilla aleatoria de 25–35 M€ + el resto en caja (20M–100M€).
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Jugadores en el mercado diario</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.marketDailyPlayersCount ?? 10} jugadores
              </span>
            </div>
            <input
              type="range"
              min="4"
              max="25"
              step="1"
              disabled={readOnly}
              value={settings.marketDailyPlayersCount ?? 10}
              onChange={(e) => patch({ marketDailyPlayersCount: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Agentes libres publicados en cada renovación del mercado (rango 4–25).
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Entrenadores por mercado</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.marketDailyCoachesCount ?? 3} entrenadores
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="6"
              step="1"
              disabled={readOnly}
              value={settings.marketDailyCoachesCount ?? 3}
              onChange={(e) => patch({ marketDailyCoachesCount: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Entrenadores aleatorios de los 20 clubes en cada mercado (rango 1–6).
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Mercados al día</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.marketRefreshesPerDay ?? 1} / día
              </span>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {([1, 2, 3, 4] as const).map((n) => {
                const active = (settings.marketRefreshesPerDay ?? 1) === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={readOnly}
                    onClick={() => patch({ marketRefreshesPerDay: n })}
                    className={`rounded border py-1.5 text-xs font-bold tabular-nums transition-colors ${
                      active
                        ? "border-[#14532D] bg-[#14532D] text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    } ${readOnly ? "cursor-not-allowed opacity-60" : ""}`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              Horarios: {getMarketRefreshSchedule(settings.marketRefreshesPerDay ?? 1).hoursLabel}.
            </p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Máx. mismo club en el 11</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {settings.maxSameClubInLineup} jugadores
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="11"
              step="1"
              disabled={readOnly}
              value={settings.maxSameClubInLineup}
              onChange={(e) => patch({ maxSameClubInLineup: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">Evita o permite &ldquo;All-In&rdquo; a un club real.</p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Prima por punto fantasy</label>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatEuros(settings.prizePerPoint)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="500000"
              step="25000"
              disabled={readOnly}
              value={settings.prizePerPoint}
              onChange={(e) => patch({ prizePerPoint: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">Defecto: 100.000 € por punto (0–500k€).</p>
          </div>

          <div>
            <div className="flex justify-between">
              <label className="font-semibold text-slate-700">Prima victoria duelo 1v1</label>
              <span className="font-bold text-[#14532D] tabular-nums">
                {formatEuros(settings.prizeH2HWin)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="5000000"
              step="250000"
              disabled={readOnly}
              value={settings.prizeH2HWin}
              onChange={(e) => patch({ prizeH2HWin: Number(e.target.value) })}
              className="mt-2 w-full accent-[#14532D]"
            />
            <p className="mt-1 text-[11px] text-slate-500">Defecto: 1 M€ por victoria (0–5 M€).</p>
          </div>
        </div>
      </section>

      {/* 4. Multiplicadores de Capitán por Posición */}
      {settings.captainsEnabled && (
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
            <Trophy className="h-4 w-4 text-[#D97706]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Multiplicadores de Capitán por Demarcación
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4 text-xs">
            {(
              [
                { pos: "GK" as Position, label: "Portero (POR)" },
                { pos: "DEF" as Position, label: "Defensa (DEF)" },
                { pos: "MID" as Position, label: "Medio (MED)" },
                { pos: "FWD" as Position, label: "Delantero (DEL)" },
              ] as const
            ).map(({ pos, label }) => (
              <div key={pos} className="rounded border border-slate-200 bg-slate-50 p-3">
                <label className="block text-[11px] font-semibold text-slate-600">{label}</label>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-400">×</span>
                  <input
                    type="number"
                    min="1"
                    max="3"
                    step="0.05"
                    disabled={readOnly}
                    value={settings.captainMultipliers[pos]}
                    onChange={(e) => patchCaptain(pos, Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-slate-900 tabular-nums focus:border-[#14532D] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Nota de acumulación */}
      <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <Shield className="h-4 w-4 shrink-0 text-[#14532D]" />
        <span>
          <strong>Regla de puntuación:</strong> Sin tope máximo de puntos por jornada. Todos los
          multiplicadores activos (Capitán, Sinergia de Entrenador +20% y Bonus Victoria Real +20%)
          se <strong>acumulan entre sí</strong>.
        </span>
      </div>
    </div>
  );
}
