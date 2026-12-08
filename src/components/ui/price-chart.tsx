"use client";

import React from "react";
import { PricePoint } from "@/lib/types";
import { formatEuros } from "@/lib/format";

export function PriceChart({ history }: { history: PricePoint[] }) {
  if (history.length === 0) {
    return <p className="text-xs text-slate-500">Sin historial de valor todavía.</p>;
  }

  const width = 560;
  const height = 180;
  const padX = 48;
  const padY = 20;

  const values = history.map((h) => h.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(maxVal - minVal, 500_000);
  const yMin = Math.max(0, minVal - range * 0.15);
  const yMax = maxVal + range * 0.15;

  const points = history.map((h, i) => {
    const x =
      history.length === 1
        ? width / 2
        : padX + (i / (history.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((h.value - yMin) / Math.max(1, yMax - yMin)) * (height - padY * 2);
    return { x, y, ...h };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPath = `M ${points[0].x},${height - padY} L ${points
    .map((p) => `${p.x},${p.y}`)
    .join(" L ")} L ${points[points.length - 1].x},${height - padY} Z`;

  const gridLevels = [0, 0.5, 1];

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height + 16}`} className="w-full h-auto overflow-visible">
        {gridLevels.map((ratio, idx) => {
          const val = yMin + ratio * (yMax - yMin);
          const y = height - padY - ratio * (height - padY * 2);
          return (
            <g key={idx}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#E2E8F0"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748B"
                className="tabular-nums"
              >
                {(val / 1_000_000).toFixed(1)}M
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="#14532D" fillOpacity="0.08" />
        <polyline
          fill="none"
          stroke="#14532D"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />

        {points.map((pt) => (
          <g key={pt.round}>
            <circle cx={pt.x} cy={pt.y} r="4" fill="#FFFFFF" stroke="#14532D" strokeWidth="2" />
            <title>
              Jornada {pt.round}: {formatEuros(pt.value)}
            </title>
            <text
              x={pt.x}
              y={height + 6}
              textAnchor="middle"
              fontSize="10"
              fill="#64748B"
              className="tabular-nums"
            >
              J{pt.round}
            </text>
          </g>
        ))}
      </svg>

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
        <span>Mínimo: <strong className="text-slate-700">{formatEuros(minVal)}</strong></span>
        <span>Máximo: <strong className="text-slate-700">{formatEuros(maxVal)}</strong></span>
        <span>
          Actual: <strong className="text-[#14532D]">{formatEuros(history[history.length - 1].value)}</strong>
        </span>
      </div>
    </div>
  );
}
