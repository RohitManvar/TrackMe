"use client";

import React, { useState } from "react";
import { CATEGORY_META, type ExpenseCategory } from "@/lib/finance/constants";
import { formatINR } from "@/lib/finance/format";
import type { CategoryBreakdownItem } from "@/lib/finance/analytics";

export interface BarChartDatum {
  key: string;
  label: string;
  amount: number;
  limit: number;
  subLabel?: string;
}

export function InteractiveBarChart({
  title,
  subtitle,
  data,
  limitLabel,
}: {
  title: string;
  subtitle?: string;
  data: BarChartDatum[];
  limitLabel?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const maxLimit = data.reduce((m, d) => Math.max(m, d.limit), 0);
  const maxVal = Math.max(10, maxLimit, ...data.map((d) => d.amount));
  const chartHeight = 160;
  const chartWidth = Math.max(320, data.length * 36);
  const padTop = 16;
  const padBottom = 28;
  const usableH = chartHeight - padTop - padBottom;

  const refLimit = data[0]?.limit || 0;
  const limitY = refLimit > 0 ? padTop + usableH * (1 - refLimit / maxVal) : null;
  const activeItem = activeIdx !== null ? data[activeIdx] : null;

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          {subtitle && <p className="text-[11px] text-[var(--text-muted)]">{subtitle}</p>}
        </div>
        <div className="text-right min-h-[32px]">
          {activeItem ? (
            <div className="text-xs tabular-nums">
              <span className="font-semibold">{formatINR(activeItem.amount)}</span>
              <span className="text-[var(--text-muted)] ml-1.5">
                ({activeItem.label}
                {activeItem.subLabel ? ` • ${activeItem.subLabel}` : ""})
              </span>
            </div>
          ) : (
            limitLabel && <span className="text-[11px] text-[var(--text-muted)] tabular-nums">{limitLabel}</span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-44 min-w-[300px] select-none"
          role="img"
          aria-label={title}
        >
          {/* Baseline */}
          <line
            x1={0}
            y1={padTop + usableH}
            x2={chartWidth}
            y2={padTop + usableH}
            stroke="currentColor"
            className="text-[var(--border-color)]"
            strokeWidth={1}
          />

          {/* Budget Limit Reference Line */}
          {limitY !== null && (
            <line
              x1={0}
              y1={limitY}
              x2={chartWidth}
              y2={limitY}
              stroke="#f59e0b"
              strokeWidth={1.25}
              strokeDasharray="4 4"
              opacity={0.8}
            />
          )}

          {data.map((d, idx) => {
            const slotW = chartWidth / Math.max(1, data.length);
            const barW = Math.min(26, Math.max(10, slotW * 0.56));
            const x = idx * slotW + (slotW - barW) / 2;
            const barH = d.amount > 0 ? Math.max(3, (d.amount / maxVal) * usableH) : 2;
            const y = padTop + usableH - barH;
            const over = d.limit > 0 && d.amount > d.limit;
            const fill = d.amount === 0 ? "var(--ring-track)" : over ? "#f43f5e" : "#10b981";
            const isHovered = activeIdx === idx;
            const showLabel = data.length <= 14 || idx % 2 === 0 || idx === data.length - 1;

            return (
              <g
                key={d.key}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(idx === activeIdx ? null : idx)}
                className="cursor-pointer"
              >
                <rect x={idx * slotW} y={0} width={slotW} height={chartHeight} fill="transparent" />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={fill}
                  opacity={activeIdx === null || isHovered ? 1 : 0.45}
                />
                {showLabel && (
                  <text
                    x={x + barW / 2}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fontSize={9}
                    fill="currentColor"
                    className="text-[var(--text-muted)]"
                  >
                    {d.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function SpendingTrendLineChart({
  title,
  data,
}: {
  title: string;
  data: Array<{ key: string; label: string; amount: number }>;
}) {
  const maxVal = Math.max(10, ...data.map((d) => d.amount));
  const width = 560;
  const height = 140;
  const padX = 16;
  const padY = 16;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = data.map((d, i) => {
    const x = padX + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
    const y = padY + innerH * (1 - d.amount / maxVal);
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    points.length > 0
      ? `M ${points[0].x},${padY + innerH} L ${points.map((p) => `${p.x},${p.y}`).join(" L ")} L ${
          points[points.length - 1].x
        },${padY + innerH} Z`
      : "";

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36" role="img" aria-label={title}>
        <defs>
          <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {areaPath && <path d={areaPath} fill="url(#trendGrad)" />}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#10b981"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {points.map((p) => (
          <circle key={p.key} cx={p.x} cy={p.y} r={3} fill="#10b981" />
        ))}
      </svg>
    </div>
  );
}

export function CategoryDonutChart({ items }: { items: CategoryBreakdownItem[] }) {
  const total = items.reduce((s, i) => s + i.amount, 0);
  const r = 48;
  const c = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="flex items-center justify-center">
      <div className="relative h-36 w-36">
        <svg viewBox="0 0 130 130" className="h-36 w-36 -rotate-90" aria-label="Category breakdown donut chart">
          <circle cx="65" cy="65" r={r} fill="none" strokeWidth="14" className="stroke-[var(--ring-track)]" />
          {total > 0 &&
            items.map((item) => {
              const frac = item.amount / total;
              const dashLen = frac * c;
              const dashOffset = -cumulative * c;
              cumulative += frac;
              const color = CATEGORY_META[item.category as ExpenseCategory]?.color || "#64748b";
              return (
                <circle
                  key={item.category}
                  cx="65"
                  cy="65"
                  r={r}
                  fill="none"
                  strokeWidth="14"
                  stroke={color}
                  strokeDasharray={`${dashLen} ${c}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Total</span>
          <span className="text-sm font-semibold tabular-nums">{formatINR(total)}</span>
        </div>
      </div>
    </div>
  );
}
