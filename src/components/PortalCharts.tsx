'use client';

import { useId, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, GitBranch, Sparkles } from 'lucide-react';
import {
  getConceptExplanation,
  getStatusExplanation,
} from '@/domain/explanations';
import { translateStatus } from '@/domain/i18n';
import type { RequestStatus } from '@/domain/types';
import { HelpTooltip, InfoHint } from './HelpTooltip';
import { useLanguage } from './LanguageProvider';

export interface ChartPalettePair {
  from: string;
  to: string;
}

/**
 * Curated Vitara Green & harmonious accent gradients (distinct, high-clarity across Light & Dark themes)
 */
export const VITARA_CHART_GRADIENTS: ChartPalettePair[] = [
  { from: '#15803d', to: '#4ade80' }, // Emerald Leaf
  { from: '#0f766e', to: '#2dd4bf' }, // Celadon Teal
  { from: '#65a30d', to: '#bef264' }, // Pistachio Lime
  { from: '#0284c7', to: '#7dd3fc' }, // Mint Sky
  { from: '#d97706', to: '#fcd34d' }, // Warm Harvest Amber
  { from: '#e11d48', to: '#fda4af' }, // Soft Coral Rose
  { from: '#166534', to: '#86efac' }, // Deep Forest
  { from: '#64748b', to: '#cbd5e1' }, // Sage Slate
];

function cleanSvgId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcBand(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerR, startDeg);
  const outerEnd = polarToCartesian(cx, cy, outerR, endDeg);
  const innerEnd = polarToCartesian(cx, cy, innerR, endDeg);
  const innerStart = polarToCartesian(cx, cy, innerR, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/* ============================================================================
   1. DonutChart — Segmented Gradient Radial Ring with Halftone Dot Overlay
   ============================================================================ */

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  colorFrom?: string;
  colorTo?: string;
  hint?: string;
}

interface DonutChartProps {
  title: string;
  subtitle?: string;
  helpTitle?: string;
  helpText?: string;
  centerLabel: string;
  centerValue: string | number;
  segments: DonutSegment[];
  activeKey?: string | null;
  onSelectSegment?: (key: string) => void;
  emptyText?: string;
}

export function normalizeDonutSweeps(
  values: number[],
  gapDeg: number,
  minSweepDeg = 4,
  maxTotalDeg = 359.2
): Array<{ startDeg: number; endDeg: number; midDeg: number }> {
  const total = values.reduce((acc, v) => acc + v, 0);
  if (total <= 0 || values.length === 0) return [];
  const totalGap = gapDeg * values.length;
  const usableDeg = Math.max(10, Math.min(maxTotalDeg, 360 - totalGap));
  const rawSweeps = values.map((v) => Math.max(minSweepDeg, (v / total) * usableDeg));
  const sweepSum = rawSweeps.reduce((acc, s) => acc + s, 0);
  const scale = sweepSum > usableDeg ? usableDeg / sweepSum : 1;

  let cursor = 0;
  return rawSweeps.map((s) => {
    const sweep = s * scale;
    const startDeg = cursor;
    const endDeg = Math.min(maxTotalDeg, cursor + sweep);
    const midDeg = (startDeg + endDeg) / 2;
    cursor = endDeg + gapDeg;
    return { startDeg, endDeg, midDeg };
  });
}

export function DonutChart({
  title,
  subtitle,
  helpTitle,
  helpText,
  centerLabel,
  centerValue,
  segments,
  activeKey,
  onSelectSegment,
  emptyText,
}: DonutChartProps) {
  const { lang } = useLanguage();
  const uid = cleanSvgId(useId());
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const resolvedEmptyText =
    emptyText ??
    (lang === 'fr'
      ? 'Aucune donnée disponible pour le moment.'
      : 'No data available yet.');

  const nonZero = useMemo(
    () => segments.filter((s) => s.value > 0),
    [segments]
  );
  const total = useMemo(
    () => nonZero.reduce((acc, s) => acc + s.value, 0),
    [nonZero]
  );

  const computedSlices = useMemo(() => {
    if (total === 0) return [];
    const gapDeg = nonZero.length > 1 ? 3.5 : 0.8;
    const arcs = normalizeDonutSweeps(
      nonZero.map((s) => s.value),
      gapDeg
    );

    return nonZero.map((seg, idx) => {
      const palette =
        VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
      const arc = arcs[idx];

      return {
        ...seg,
        idx,
        colorFrom: seg.colorFrom ?? palette.from,
        colorTo: seg.colorTo ?? palette.to,
        startDeg: arc.startDeg,
        endDeg: arc.endDeg,
        midDeg: arc.midDeg,
        pct: Math.round((seg.value / total) * 100),
      };
    });
  }, [nonZero, total]);

  const focusedKey = hoveredKey ?? activeKey ?? null;
  const focusedSlice =
    computedSlices.find((s) => s.key === focusedKey) ?? null;

  return (
    <div className="relative rounded-3xl surface-card p-5 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              {title}
            </h4>
            {helpText && (
              <InfoHint
                title={helpTitle ?? title}
                content={helpText}
                placement="top"
                align="start"
              />
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {total === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] px-4 text-center text-xs text-[var(--text-muted)]">
          {resolvedEmptyText}
        </div>
      ) : (
        <>
          <div className="relative mx-auto flex h-52 w-52 items-center justify-center">
            <svg
              viewBox="0 0 220 220"
              className="h-52 w-52 overflow-visible select-none"
              role="img"
              aria-label={title}
            >
              <defs>
                <pattern
                  id={`dots-${uid}`}
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="2" cy="2" r="0.9" fill="#ffffff" fillOpacity="0.22" />
                </pattern>
                {computedSlices.map((s) => (
                  <linearGradient
                    key={s.key}
                    id={`grad-${uid}-${s.idx}`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor={s.colorFrom} />
                    <stop offset="100%" stopColor={s.colorTo} />
                  </linearGradient>
                ))}
              </defs>

              {/* Soft outer halo track */}
              <circle
                cx="110"
                cy="110"
                r="82"
                fill="none"
                stroke="var(--bg-elevated)"
                strokeWidth="28"
              />

              {computedSlices.map((s) => {
                const isFocused = focusedKey === s.key;
                const dimmed = focusedKey !== null && !isFocused;
                const outerR = isFocused ? 99 : 95;
                const innerR = isFocused ? 66 : 67;
                const rad = ((s.midDeg - 90) * Math.PI) / 180;
                const tx = isFocused ? Math.cos(rad) * 3.5 : 0;
                const ty = isFocused ? Math.sin(rad) * 3.5 : 0;
                const pathD = describeArcBand(
                  110,
                  110,
                  outerR,
                  innerR,
                  s.startDeg,
                  s.endDeg
                );

                return (
                  <g
                    key={s.key}
                    transform={`translate(${tx.toFixed(2)}, ${ty.toFixed(2)})`}
                    style={{
                      transition: 'transform 200ms cubic-bezier(0.22,1,0.36,1), opacity 180ms ease',
                      opacity: dimmed ? 0.52 : 1,
                    }}
                    className={onSelectSegment ? 'cursor-pointer' : 'cursor-default'}
                    onMouseEnter={() => setHoveredKey(s.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onSelectSegment?.(s.key)}
                  >
                    <path
                      d={pathD}
                      fill={`url(#grad-${uid}-${s.idx})`}
                      stroke="var(--bg-surface)"
                      strokeWidth="1.2"
                    />
                    <path
                      d={pathD}
                      fill={`url(#dots-${uid})`}
                      pointerEvents="none"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Center readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
              <span className="font-mono-tabular text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {focusedSlice ? focusedSlice.value : centerValue}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[11px] font-medium text-[var(--text-secondary)]">
                {focusedSlice
                  ? `${focusedSlice.label} (${focusedSlice.pct}%)`
                  : centerLabel}
              </span>
            </div>

            {/* Floating Hover Popover Card (Reference Inspired) */}
            {focusedSlice && (
              <div
                role="status"
                className="pointer-events-none absolute -bottom-1 right-0 z-20 max-w-[200px] rounded-2xl border px-3 py-2 shadow-xl animate-tooltip-pop"
                style={{
                  backgroundColor: 'var(--header-bg)',
                  borderColor: 'var(--header-border)',
                  color: 'var(--header-text)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="truncate">{focusedSlice.label}</span>
                  <span
                    className="font-mono-tabular"
                    style={{ color: 'var(--header-accent)' }}
                  >
                    {focusedSlice.pct}%
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] leading-snug opacity-90">
                  {focusedSlice.hint ??
                    (lang === 'fr'
                      ? `${focusedSlice.value} élément(s) dans ce groupe.`
                      : `${focusedSlice.value} item(s) in this group.`)}
                </p>
              </div>
            )}
          </div>

          {/* Interactive Legend */}
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {computedSlices.map((s) => {
              const isFocused = focusedKey === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onMouseEnter={() => setHoveredKey(s.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSelectSegment?.(s.key)}
                  className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition-all btn-tactile ${
                    onSelectSegment ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isFocused
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        background: `linear-gradient(135deg, ${s.colorFrom}, ${s.colorTo})`,
                      }}
                    />
                    <span className="truncate font-medium">{s.label}</span>
                  </span>
                  <span className="shrink-0 font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {s.value}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   2. StackedCapsuleChart — Stacked Rounded Capsule Columns ("Time Summary Stats")
   ============================================================================ */

export interface CapsuleSeriesMeta {
  key: string;
  label: string;
  colorFrom: string;
  colorTo: string;
}

export interface CapsuleColumn {
  key: string;
  label: string;
  shortLabel?: string;
  values: Record<string, number>;
  hint?: string;
}

interface StackedCapsuleChartProps {
  title: string;
  subtitle?: string;
  helpTitle?: string;
  helpText?: string;
  series: CapsuleSeriesMeta[];
  columns: CapsuleColumn[];
  activeColumnKey?: string | null;
  onSelectColumn?: (key: string) => void;
  emptyText?: string;
}

export function StackedCapsuleChart({
  title,
  subtitle,
  helpTitle,
  helpText,
  series,
  columns,
  activeColumnKey,
  onSelectColumn,
  emptyText,
}: StackedCapsuleChartProps) {
  const { lang } = useLanguage();
  const uid = cleanSvgId(useId());
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const resolvedEmptyText =
    emptyText ??
    (lang === 'fr'
      ? 'Aucune donnée à afficher pour le moment.'
      : 'No column data yet.');

  const colTotals = useMemo(
    () =>
      columns.map((col) =>
        series.reduce((sum, s) => sum + Math.max(0, col.values[s.key] ?? 0), 0)
      ),
    [columns, series]
  );

  const maxTotal = useMemo(() => {
    const rawMax = Math.max(1, ...colTotals);
    if (rawMax <= 5) return 5;
    if (rawMax <= 10) return 10;
    const step = rawMax <= 25 ? 5 : rawMax <= 60 ? 10 : 20;
    return Math.ceil(rawMax / step) * step;
  }, [colTotals]);

  const yTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxTotal * f)),
    [maxTotal]
  );

  const focusedColIdx = useMemo(() => {
    const k = hoveredKey ?? activeColumnKey ?? null;
    if (!k) return -1;
    return columns.findIndex((c) => c.key === k);
  }, [hoveredKey, activeColumnKey, columns]);

  const chartHeight = 160;
  const chartTop = 10;
  const chartBottom = chartTop + chartHeight;
  const colCount = Math.max(1, columns.length);
  const colWidth = colCount <= 8 ? 36 : 24;
  const colGap = colCount <= 8 ? 22 : 10;
  const leftPad = 32;
  const rightPad = 14;
  const svgWidth = Math.max(
    340,
    leftPad + rightPad + colCount * colWidth + Math.max(0, colCount - 1) * colGap
  );
  const svgHeight = chartBottom + 28;

  // Maximum discrete capsule blocks per column for crisp pill texture
  const MAX_DISCRETE_CAPSULES = 10;

  return (
    <div className="relative rounded-3xl surface-card p-5 flex flex-col justify-between gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              {title}
            </h4>
            {helpText && (
              <InfoHint
                title={helpTitle ?? title}
                content={helpText}
                placement="top"
                align="start"
              />
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}
        </div>

        {/* Series Legend */}
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[var(--text-secondary)]">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{
                  background: `linear-gradient(135deg, ${s.colorFrom}, ${s.colorTo})`,
                }}
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      </div>

      {columns.length === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] px-4 text-center text-xs text-[var(--text-muted)]">
          {resolvedEmptyText}
        </div>
      ) : (
        <div className="relative">
          <div className="overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-52 w-full min-w-[340px] select-none"
              role="img"
              aria-label={title}
            >
              <defs>
                <pattern
                  id={`capdots-${uid}`}
                  width="5"
                  height="5"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="1.8" cy="1.8" r="0.75" fill="#ffffff" fillOpacity="0.22" />
                </pattern>
                {series.map((s) => (
                  <linearGradient
                    key={s.key}
                    id={`capgrad-${uid}-${cleanSvgId(s.key)}`}
                    x1="0%"
                    y1="100%"
                    x2="0%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor={s.colorFrom} />
                    <stop offset="100%" stopColor={s.colorTo} />
                  </linearGradient>
                ))}
              </defs>

              {/* Dashed Y-axis horizontal guides */}
              {yTicks.map((tick) => {
                const y =
                  chartBottom - (tick / Math.max(1, maxTotal)) * chartHeight;
                return (
                  <g key={tick}>
                    <line
                      x1={leftPad}
                      y1={y}
                      x2={svgWidth - rightPad}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeDasharray={tick === 0 ? undefined : '3 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={leftPad - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Columns */}
              {columns.map((col, cIdx) => {
                const x = leftPad + cIdx * (colWidth + colGap);
                const total = colTotals[cIdx] ?? 0;
                const isFocused = focusedColIdx === cIdx;
                const isDimmed = focusedColIdx >= 0 && !isFocused;

                // Build capsule pills bottom-to-top
                const pills: Array<{
                  y: number;
                  h: number;
                  seriesKey: string;
                }> = [];

                if (total > 0) {
                  const totalPx = Math.max(
                    12,
                    (total / Math.max(1, maxTotal)) * chartHeight
                  );
                  // Convert series portions into crisp discrete capsules (1..MAX_DISCRETE_CAPSULES)
                  const rawCapsules = Math.max(
                    1,
                    Math.min(
                      MAX_DISCRETE_CAPSULES,
                      Math.round((total / Math.max(1, maxTotal)) * MAX_DISCRETE_CAPSULES)
                    )
                  );

                  // Proportional allocation across positive series so every active series gets at least 1 capsule
                  const activeSeries = series.filter(
                    (s) => (col.values[s.key] ?? 0) > 0
                  );
                  const capsuleCount = Math.max(activeSeries.length, rawCapsules);
                  const gapPx = 2.5;
                  const unitH = Math.max(
                    5,
                    (totalPx - gapPx * Math.max(0, capsuleCount - 1)) /
                      capsuleCount
                  );

                  // Allocate integer capsule counts per active series
                  const allocs = activeSeries.map((s) => ({
                    key: s.key,
                    exact: ((col.values[s.key] ?? 0) / total) * capsuleCount,
                    count: 1,
                  }));
                  let remaining = capsuleCount - allocs.length;
                  const remainders = allocs
                    .map((a, idx) => ({ idx, rem: Math.max(0, a.exact - 1) }))
                    .sort((a, b) => b.rem - a.rem);
                  let rCursor = 0;
                  while (remaining > 0 && remainders.length > 0) {
                    allocs[remainders[rCursor % remainders.length].idx].count += 1;
                    remaining -= 1;
                    rCursor += 1;
                  }

                  let cursorY = chartBottom;
                  for (const a of allocs) {
                    for (let k = 0; k < a.count; k++) {
                      const topY = cursorY - unitH;
                      pills.push({
                        y: topY,
                        h: unitH,
                        seriesKey: a.key,
                      });
                      cursorY = topY - gapPx;
                    }
                  }
                }

                return (
                  <g
                    key={col.key}
                    className={onSelectColumn ? 'cursor-pointer' : 'cursor-default'}
                    style={{
                      opacity: isDimmed ? 0.55 : 1,
                      transition: 'opacity 160ms ease',
                    }}
                    onMouseEnter={() => setHoveredKey(col.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onSelectColumn?.(col.key)}
                  >
                    {/* Placeholder Capsule Column Background */}
                    <rect
                      x={x}
                      y={chartTop}
                      width={colWidth}
                      height={chartHeight}
                      rx={Math.min(7, colWidth / 3)}
                      fill="var(--bg-elevated)"
                      stroke={
                        isFocused ? 'var(--accent-border)' : 'transparent'
                      }
                      strokeWidth="1.2"
                    />

                    {/* Stacked Gradient Capsules */}
                    {pills.map((p, pIdx) => (
                      <g key={pIdx}>
                        <rect
                          x={x + 1.5}
                          y={p.y}
                          width={colWidth - 3}
                          height={p.h}
                          rx={Math.min(5, (colWidth - 3) / 3)}
                          fill={`url(#capgrad-${uid}-${cleanSvgId(p.seriesKey)})`}
                        />
                        <rect
                          x={x + 1.5}
                          y={p.y}
                          width={colWidth - 3}
                          height={p.h}
                          rx={Math.min(5, (colWidth - 3) / 3)}
                          fill={`url(#capdots-${uid})`}
                          pointerEvents="none"
                        />
                      </g>
                    ))}

                    {/* Active Vertical Needle Line (Reference Detail) */}
                    {isFocused && (
                      <line
                        x1={x + colWidth / 2}
                        y1={chartTop + 2}
                        x2={x + colWidth / 2}
                        y2={chartBottom}
                        stroke="var(--text-primary)"
                        strokeOpacity="0.45"
                        strokeWidth="1.25"
                        pointerEvents="none"
                      />
                    )}

                    {/* X-axis label */}
                    <text
                      x={x + colWidth / 2}
                      y={chartBottom + 17}
                      textAnchor="middle"
                      fill={
                        isFocused ? 'var(--text-primary)' : 'var(--text-muted)'
                      }
                      fontWeight={isFocused ? 600 : 500}
                      fontSize="10"
                    >
                      {col.shortLabel ?? col.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Floating Popover Card for Hovered / Selected Column */}
          {focusedColIdx >= 0 && columns[focusedColIdx] && (
            <div
              role="status"
              className="pointer-events-none absolute right-2 top-1 z-20 min-w-[185px] max-w-[240px] rounded-2xl border px-3 py-2.5 shadow-xl animate-tooltip-pop"
              style={{
                backgroundColor: 'var(--header-bg)',
                borderColor: 'var(--header-border)',
                color: 'var(--header-text)',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                <span>{columns[focusedColIdx].label}</span>
                <span
                  className="font-mono-tabular"
                  style={{ color: 'var(--header-accent)' }}
                >
                  {lang === 'fr'
                    ? `Total : ${colTotals[focusedColIdx]}`
                    : `${colTotals[focusedColIdx]} total`}
                </span>
              </div>
              <div className="mt-1.5 space-y-1">
                {series
                  .filter(
                    (s) => (columns[focusedColIdx].values[s.key] ?? 0) > 0
                  )
                  .map((s) => (
                    <div
                      key={s.key}
                      className="flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="inline-flex items-center gap-1.5 opacity-90">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            background: `linear-gradient(135deg, ${s.colorFrom}, ${s.colorTo})`,
                          }}
                        />
                        {s.label}
                      </span>
                      <span className="font-mono-tabular font-semibold">
                        {columns[focusedColIdx].values[s.key] ?? 0}
                      </span>
                    </div>
                  ))}
              </div>
              {columns[focusedColIdx].hint && (
                <p className="mt-1.5 border-t border-white/10 pt-1 text-[10px] opacity-80">
                  {columns[focusedColIdx].hint}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. SegmentedPillSummaryGrid — Reference Bottom Strip ("Totals By Group")
   ============================================================================ */

export interface PillSummarySegment {
  key: string;
  label: string;
  value: number;
  colorFrom: string;
  colorTo: string;
}

export interface PillSummaryCardItem {
  key: string;
  title: string;
  subtitle: string;
  totalValue: string | number;
  hint: string;
  segments: PillSummarySegment[];
  active?: boolean;
}

interface SegmentedPillSummaryGridProps {
  title: string;
  subtitle?: string;
  helpTitle?: string;
  helpText?: string;
  items: PillSummaryCardItem[];
  onSelectCard?: (key: string) => void;
}

export function SegmentedPillSummaryGrid({
  title,
  subtitle,
  helpTitle,
  helpText,
  items,
  onSelectCard,
}: SegmentedPillSummaryGridProps) {
  return (
    <div className="rounded-3xl surface-card p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              {title}
            </h4>
            {helpText && (
              <InfoHint
                title={helpTitle ?? title}
                content={helpText}
                placement="top"
                align="start"
              />
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => {
          const segTotal = item.segments.reduce((acc, s) => acc + s.value, 0);
          return (
            <HelpTooltip
              key={item.key}
              title={item.title}
              content={item.hint}
              placement="top"
              className="block w-full"
            >
              <button
                type="button"
                onClick={() => onSelectCard?.(item.key)}
                className={`flex h-full w-full flex-col justify-between rounded-2xl border p-3.5 text-left transition-all card-interactive ${
                  onSelectCard ? 'cursor-pointer' : 'cursor-default'
                } ${
                  item.active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </span>
                  <span className="font-mono-tabular text-base font-bold text-[var(--text-primary)]">
                    {item.totalValue}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                  {item.subtitle}
                </p>

                {/* Multi-segment rounded gradient capsule bar */}
                <div className="mt-3 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--bg-surface)] p-0.5">
                  {segTotal === 0 ? (
                    <div className="h-full w-full rounded-full bg-[var(--border-subtle)] opacity-50" />
                  ) : (
                    item.segments
                      .filter((s) => s.value > 0)
                      .map((s) => {
                        const pct = Math.max(8, (s.value / segTotal) * 100);
                        return (
                          <div
                            key={s.key}
                            style={{
                              width: `${pct}%`,
                              background: `linear-gradient(90deg, ${s.colorFrom}, ${s.colorTo})`,
                            }}
                            className="h-full rounded-full bar-fill-transition"
                          />
                        );
                      })
                  )}
                </div>

                {segTotal > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-[var(--text-muted)]">
                    {item.segments
                      .filter((s) => s.value > 0)
                      .slice(0, 3)
                      .map((s) => (
                        <span
                          key={s.key}
                          className="inline-flex items-center gap-1"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: s.colorTo }}
                          />
                          {s.label}: {s.value}
                        </span>
                      ))}
                  </div>
                )}
              </button>
            </HelpTooltip>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   4. HorizontalBarChart — Animated Gradient Capsule Horizontal Bars
   ============================================================================ */

export interface HorizontalBarItem {
  key: string;
  label: string;
  value: number;
  max?: number;
  colorFrom?: string;
  colorTo?: string;
  badge?: string;
  hint?: string;
}

interface HorizontalBarChartProps {
  title: string;
  subtitle?: string;
  helpTitle?: string;
  helpText?: string;
  items: HorizontalBarItem[];
  valueSuffix?: string;
  onSelectItem?: (key: string) => void;
  emptyText?: string;
}

export function HorizontalBarChart({
  title,
  subtitle,
  helpTitle,
  helpText,
  items,
  valueSuffix = '',
  onSelectItem,
  emptyText,
}: HorizontalBarChartProps) {
  const { lang } = useLanguage();
  const resolvedEmptyText =
    emptyText ??
    (lang === 'fr' ? 'Aucun élément à afficher.' : 'No items to display.');
  const maxVal = useMemo(
    () => Math.max(1, ...items.map((i) => i.max ?? i.value)),
    [items]
  );

  return (
    <div className="rounded-3xl surface-card p-5 space-y-4">
      <div>
        <div className="flex items-center gap-1.5">
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </h4>
          {helpText && (
            <InfoHint
              title={helpTitle ?? title}
              content={helpText}
              placement="top"
              align="start"
            />
          )}
        </div>
        {subtitle && (
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {subtitle}
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex h-36 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] px-4 text-center text-xs text-[var(--text-muted)]">
          {resolvedEmptyText}
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item, idx) => {
            const palette =
              VITARA_CHART_GRADIENTS[idx % VITARA_CHART_GRADIENTS.length];
            const from = item.colorFrom ?? palette.from;
            const to = item.colorTo ?? palette.to;
            const denominator = item.max ?? maxVal;
            const pct = Math.min(
              100,
              Math.max(item.value > 0 ? 6 : 0, (item.value / Math.max(1, denominator)) * 100)
            );

            const rowContent = (
              <div
                onClick={() => onSelectItem?.(item.key)}
                className={`w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 transition-colors hover:border-[var(--accent-border)] ${
                  onSelectItem ? 'cursor-pointer' : ''
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.badge && (
                      <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        {item.badge}
                      </span>
                    )}
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {item.value}
                      {valueSuffix}
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)] p-0.5">
                  <div
                    className="h-full rounded-full bar-fill-transition"
                    style={{
                      width: `${pct}%`,
                      background: `linear-gradient(90deg, ${from}, ${to})`,
                    }}
                  />
                </div>
              </div>
            );

            return item.hint ? (
              <HelpTooltip
                key={item.key}
                title={item.label}
                content={item.hint}
                placement="top"
                className="block w-full"
              >
                {rowContent}
              </HelpTooltip>
            ) : (
              <div key={item.key}>{rowContent}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5. RequestLifecycleDiagram — Interactive Request Flow Diagram
   ============================================================================ */

interface RequestLifecycleDiagramProps {
  total: number;
  byStatus: Record<string, number>;
  unitCheckCount: number;
  activeStatus: RequestStatus | null;
  onSelectStatus: (status: RequestStatus) => void;
  onSelectUnitCheck?: () => void;
}

const PRIMARY_STAGES: Array<{
  status: RequestStatus;
  colorFrom: string;
  colorTo: string;
}> = [
  { status: 'Submitted', colorFrom: '#475569', colorTo: '#94a3b8' },
  { status: 'Under review', colorFrom: '#d97706', colorTo: '#fbbf24' },
  { status: 'Planned', colorFrom: '#0f766e', colorTo: '#2dd4bf' },
  { status: 'In progress', colorFrom: '#65a30d', colorTo: '#a3e635' },
  { status: 'Done', colorFrom: '#15803d', colorTo: '#4ade80' },
];

export function RequestLifecycleDiagram({
  total,
  byStatus,
  unitCheckCount,
  activeStatus,
  onSelectStatus,
  onSelectUnitCheck,
}: RequestLifecycleDiagramProps) {
  const { lang, t } = useLanguage();
  const safeTotal = Math.max(1, total);
  const chartsHelp = getConceptExplanation('charts_insights', lang);
  const backlogExp = getStatusExplanation('Backlog', lang);
  const declinedExp = getStatusExplanation('Declined', lang);
  const withdrawnExp = getStatusExplanation('Withdrawn', lang);

  return (
    <div className="rounded-3xl surface-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            <GitBranch className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                {t('chartJourneyTitle')}
              </h4>
              <InfoHint
                title={chartsHelp.title}
                content={chartsHelp.body}
                placement="top"
                align="start"
              />
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {t('chartJourneySub')}
            </p>
          </div>
        </div>

        {/* Secondary Branches (Backlog / Unit Check / Closed) */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <HelpTooltip
            title={backlogExp.title}
            content={backlogExp.body}
            placement="top"
          >
            <button
              type="button"
              onClick={() => onSelectStatus('Backlog')}
              className={`rounded-full border px-2.5 py-1 font-medium btn-tactile cursor-pointer ${
                activeStatus === 'Backlog'
                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)] border-transparent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {translateStatus('Backlog', lang)} ({byStatus.Backlog ?? 0})
            </button>
          </HelpTooltip>

          {onSelectUnitCheck && (
            <HelpTooltip
              title={
                lang === 'fr' ? 'Validation chef d’unité' : 'Unit Lead Check'
              }
              content={
                lang === 'fr'
                  ? 'Demandes ouvertes en attente de confirmation d’un chef d’unité.'
                  : 'Open requests waiting for an affected Unit Lead to confirm or flag cross-team impact.'
              }
              placement="top"
            >
              <button
                type="button"
                onClick={onSelectUnitCheck}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium badge-warning btn-tactile cursor-pointer"
              >
                <Clock className="h-3 w-3" />
                {lang === 'fr' ? 'Vérif. unité' : 'Unit Check'} ({unitCheckCount})
              </button>
            </HelpTooltip>
          )}

          <HelpTooltip
            title={declinedExp.title}
            content={declinedExp.body}
            placement="top"
            align="end"
          >
            <button
              type="button"
              onClick={() => onSelectStatus('Declined')}
              className={`inline-flex items-center justify-center rounded-full border px-2.5 py-1 font-medium btn-tactile cursor-pointer ${
                activeStatus === 'Declined'
                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)] border-transparent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {translateStatus('Declined', lang)} ({byStatus.Declined ?? 0})
            </button>
          </HelpTooltip>

          <HelpTooltip
            title={withdrawnExp.title}
            content={withdrawnExp.body}
            placement="top"
            align="end"
          >
            <button
              type="button"
              onClick={() => onSelectStatus('Withdrawn')}
              className={`inline-flex items-center justify-center rounded-full border px-2.5 py-1 font-medium btn-tactile cursor-pointer ${
                activeStatus === 'Withdrawn'
                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)] border-transparent'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {translateStatus('Withdrawn', lang)} ({byStatus.Withdrawn ?? 0})
            </button>
          </HelpTooltip>
        </div>
      </div>

      {/* Horizontal Connected Pipeline */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {PRIMARY_STAGES.map((stage, idx) => {
          const count = byStatus[stage.status] ?? 0;
          const pct = Math.round((count / safeTotal) * 100);
          const isActive = activeStatus === stage.status;
          const explanation = getStatusExplanation(stage.status, lang);

          return (
            <div key={stage.status} className="flex items-center gap-2">
              <HelpTooltip
                title={explanation.title}
                content={explanation.body}
                placement="top"
                align={idx === 0 ? 'start' : idx === 4 ? 'end' : 'center'}
                className="block flex-1"
              >
                <button
                  type="button"
                  onClick={() => onSelectStatus(stage.status)}
                  className={`w-full rounded-2xl border p-3 text-left card-interactive btn-tactile cursor-pointer ${
                    isActive
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{
                          background: `linear-gradient(135deg, ${stage.colorFrom}, ${stage.colorTo})`,
                        }}
                      />
                      {translateStatus(stage.status, lang)}
                    </span>
                    {stage.status === 'Done' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ) : stage.status === 'In progress' ? (
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ) : (
                      <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {pct}%
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="font-mono-tabular text-xl font-bold text-[var(--text-primary)]">
                      {count}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {lang === 'fr' ? 'demandes' : 'requests'}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bar-fill-transition"
                      style={{
                        width: `${Math.max(count > 0 ? 10 : 0, pct)}%`,
                        background: `linear-gradient(90deg, ${stage.colorFrom}, ${stage.colorTo})`,
                      }}
                    />
                  </div>
                </button>
              </HelpTooltip>

              {idx < PRIMARY_STAGES.length - 1 && (
                <ArrowRight
                  aria-hidden="true"
                  className="hidden h-4 w-4 shrink-0 text-[var(--text-muted)] lg:block"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
