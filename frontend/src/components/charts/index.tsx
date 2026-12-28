"use client";

import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { BarChart3, Table2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { labelStep, niceTicks } from './scale';

/* CarHub graphs: one small kit used on every page, so they all read the same way.
   Hover, touch or the arrow keys show the exact numbers; every graph also has a table. */

export const CHART_COLORS = ['var(--color-chart-1)', 'var(--color-chart-2)'] as const;

export interface ChartPoint {
  /** Short text under the axis. */
  label: string;
  /** Full text in the tooltip and the table. */
  title: string;
  values: number[];
  /** Extra line in the tooltip, e.g. "3 bookings". */
  note?: string;
}

export interface ChartSeries {
  name: string;
  color?: string;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const box = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    box.observe(ref.current);
    return () => box.disconnect();
  }, []);
  return [ref, width] as const;
}

/** 12,500 → "12.5K" on the axis; full numbers live in the tooltip and the table. */
export function useCompact() {
  const format = useFormatter();
  return (n: number) =>
    Math.abs(n) >= 10_000
      ? format.number(n, { notation: 'compact', maximumFractionDigits: 1 })
      : format.number(n, { maximumFractionDigits: 1 });
}

// ── Card around a graph: title, legend, graph ⇄ table ────────────────────────────
export function ChartCard({
  title,
  subtitle,
  series,
  data,
  unit,
  actions,
  children,
  className,
  firstColumn,
  empty,
}: {
  title: string;
  subtitle?: string;
  series: ChartSeries[];
  data: ChartPoint[];
  unit?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  firstColumn: string;
  /** Shown in place of a flat line while there is nothing to draw. */
  empty?: string;
}) {
  const tx = useTx();
  const format = useFormatter();
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={cn('flex flex-col p-5 sm:p-6', className)}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-text-muted">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            aria-pressed={asTable}
            title={asTable ? tx('Show the graph') : tx('Show the numbers')}
            aria-label={asTable ? tx('Show the graph') : tx('Show the numbers')}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-hairline text-text-muted transition-colors hover:bg-surface-raised hover:text-foreground"
          >
            {asTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {empty && data.every((d) => d.values.every((v) => !v)) ? (
        <p className="flex min-h-40 items-center justify-center rounded-xl bg-surface-raised px-6 text-center text-sm text-text-muted">{empty}</p>
      ) : asTable ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr className="border-b border-hairline text-text-muted">
                <th className="py-2 text-start font-medium">{firstColumn}</th>
                {series.map((s) => (
                  <th key={s.name} className="py-2 text-end font-medium">
                    {s.name}
                    {unit ? ` (${unit})` : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((d, i) => (
                <tr key={i} className="border-b border-hairline last:border-0">
                  <td className="py-2 text-text-muted">{d.title}</td>
                  {d.values.map((v, k) => (
                    <td key={k} className="py-2 text-end font-medium tabular text-foreground">
                      {format.number(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {series.length > 1 && (
            <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
              {series.map((s, i) => (
                <li key={s.name} className="flex items-center gap-2 text-sm text-text-muted">
                  <span className="h-3 w-3 rounded-[3px]" style={{ background: s.color ?? CHART_COLORS[i] }} />
                  {s.name}
                </li>
              ))}
            </ul>
          )}
          {children}
        </>
      )}
    </Card>
  );
}

// ── Shared plot: axis, grid, tooltip, keyboard ───────────────────────────────────
interface PlotProps {
  data: ChartPoint[];
  series: ChartSeries[];
  height?: number;
  unit?: string;
  /** Fixed top of the scale, e.g. 100 for percentages. */
  max?: number;
  /** Things you count (cars): no halves on the axis. */
  whole?: boolean;
  label: string;
}

const TOP = 14;
const BOTTOM = 30;

function Plot({
  data,
  series,
  height = 260,
  unit = '',
  max,
  whole,
  label,
  draw,
  band,
}: PlotProps & {
  band: boolean;
  draw: (g: { x: (i: number) => number; y: (v: number) => number; slot: number; base: number; active: number | null }) => React.ReactNode;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const rtl = useLocale() === 'ar';
  const format = useFormatter();
  const compact = useCompact();
  const tipId = useId();

  const peak = max ?? Math.max(...data.flatMap((d) => d.values), 0);
  const ticks = max ? [0, max / 4, max / 2, (max * 3) / 4, max] : niceTicks(peak, 4, whole);
  const top = ticks[ticks.length - 1];
  const axis = Math.max(...ticks.map((t) => compact(t).length)) * 7.4 + 14;
  const inner = Math.max(width - axis, 10);
  const slot = inner / Math.max(data.length, 1);
  const base = height - BOTTOM;
  const place = (i: number) => (band ? slot * (i + 0.5) : data.length > 1 ? 8 + ((inner - 16) * i) / (data.length - 1) : inner / 2);
  const x = (i: number) => (rtl ? inner - place(i) : axis + place(i));
  const y = (v: number) => base - (v / top) * (base - TOP);
  const step = labelStep(data.length, slot, Math.max(...data.map((d) => d.label.length)) * 7.2 + 10);

  const pick = (clientX: number, box: DOMRect) => {
    const at = clientX - box.left;
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(x(i) - at) < Math.abs(x(best) - at)) best = i;
    setActive(best);
  };
  const point = active === null ? null : data[active];
  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active), 92), Math.max(width - 92, 92));

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          aria-describedby={point ? tipId : undefined}
          tabIndex={0}
          className="block touch-pan-y rounded-md"
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!dir) return;
            e.preventDefault();
            const move = rtl ? -dir : dir;
            setActive((a) => Math.min(Math.max((a ?? (move > 0 ? -1 : data.length)) + move, 0), data.length - 1));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={rtl ? 0 : axis} x2={rtl ? inner : width} y1={y(t)} y2={y(t)} stroke="var(--color-hairline)" strokeWidth={1} />
              <text
                x={rtl ? width : axis - 10}
                y={y(t) + 4}
                textAnchor={rtl ? 'start' : 'end'}
                fontSize={12}
                fill="var(--color-text-faint)"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {compact(t)}
              </text>
            </g>
          ))}
          {draw({ x, y, slot, base, active })}
          {data.map((d, i) =>
            (data.length - 1 - i) % step === 0 ? (
              <text
                key={i}
                x={x(i)}
                y={height - 8}
                textAnchor="middle"
                fontSize={12}
                fontWeight={active === i ? 600 : 400}
                fill={active === i ? 'var(--color-foreground)' : 'var(--color-text-faint)'}
              >
                {d.label}
              </text>
            ) : null,
          )}
        </svg>
      )}
      {point && (
        <div
          id={tipId}
          role="status"
          className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 rounded-xl border border-hairline bg-popover px-3 py-2 text-start shadow-lg"
          style={{ left: tipLeft, top: 0 }}
        >
          <p className="mb-1 text-xs text-text-muted">{point.title}</p>
          {point.values.map((v, k) => (
            <p key={k} className="flex items-center gap-2 whitespace-nowrap text-sm">
              <span className="h-0.5 w-3 rounded-full" style={{ background: series[k]?.color ?? CHART_COLORS[k] }} />
              <span className="font-semibold tabular text-foreground">
                {format.number(v, { maximumFractionDigits: 1 })} {unit}
              </span>
              {series.length > 1 && <span className="text-xs text-text-muted">{series[k].name}</span>}
            </p>
          ))}
          {point.note && <p className="mt-1 text-xs text-text-muted">{point.note}</p>}
        </div>
      )}
    </div>
  );
}

/** Amounts per day or month. One or two series side by side. */
export function ColumnChart(props: PlotProps) {
  const { data, series } = props;
  return (
    <Plot
      {...props}
      band
      draw={({ x, y, slot, base, active }) => {
        const gap = 2;
        const w = Math.max(Math.min((slot * 0.68 - gap * (series.length - 1)) / series.length, 24), 3);
        const group = w * series.length + gap * (series.length - 1);
        return data.map((d, i) => (
          <g key={i} opacity={active === null || active === i ? 1 : 0.45} style={{ transition: 'opacity 120ms' }}>
            {d.values.map((v, k) => {
              const h = Math.max(base - y(v), 0);
              if (h < 0.5) return null;
              const left = x(i) - group / 2 + k * (w + gap);
              const r = Math.min(4, w / 2, h);
              return (
                <path
                  key={k}
                  d={`M${left},${base} v${-(h - r)} q0,${-r} ${r},${-r} h${w - 2 * r} q${r},0 ${r},${r} v${h - r} z`}
                  fill={series[k].color ?? CHART_COLORS[k]}
                />
              );
            })}
          </g>
        ));
      }}
    />
  );
}

/** One value that moves over time, e.g. share of cars on rent. */
export function AreaChart(props: PlotProps & { markIndex?: number; markLabel?: string }) {
  const { data, series, markIndex, markLabel } = props;
  const color = series[0].color ?? CHART_COLORS[0];
  return (
    <Plot
      {...props}
      band={false}
      draw={({ x, y, base, active }) => {
        const pts = data.map((d, i) => `${x(i)},${y(d.values[0])}`);
        const last = data.length - 1;
        return (
          <>
            {markIndex !== undefined && markIndex >= 0 && (
              <>
                <line x1={x(markIndex)} x2={x(markIndex)} y1={TOP} y2={base} stroke="var(--color-text-muted)" strokeWidth={1.5} strokeDasharray="6 4" />
                {markLabel && (
                  <text x={x(markIndex)} y={TOP - 3} textAnchor="middle" fontSize={12} fill="var(--color-text-muted)">
                    {markLabel}
                  </text>
                )}
              </>
            )}
            <path d={`M${x(0)},${base} L${pts.join(' L')} L${x(last)},${base} z`} fill={color} opacity={0.12} />
            <path d={`M${pts.join(' L')}`} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {active !== null && (
              <>
                <line x1={x(active)} x2={x(active)} y1={TOP} y2={base} stroke="var(--color-border)" strokeWidth={1} />
                <circle cx={x(active)} cy={y(data[active].values[0])} r={5} fill={color} stroke="var(--color-surface)" strokeWidth={2} />
              </>
            )}
          </>
        );
      }}
    />
  );
}

// ── Simple comparisons ───────────────────────────────────────────────────────────
/** Names with a bar and one number, biggest first. */
export function RankBars({
  rows,
  unit = '',
  onSelect,
}: {
  rows: Array<{ id: string; label: string; value: number; note?: string }>;
  unit?: string;
  onSelect?: (id: string) => void;
}) {
  const format = useFormatter();
  const peak = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-1">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span dir="auto" className="min-w-0 truncate text-sm text-foreground">{r.label}</span>
              <span className="shrink-0 text-sm font-semibold tabular text-foreground">
                {format.number(r.value)} <span className="font-normal text-text-faint">{unit}</span>
              </span>
            </span>
            <span className="mt-1.5 block h-2 w-full rounded-full bg-surface-raised">
              <span className="block h-2 rounded-full" style={{ width: `${Math.max((r.value / peak) * 100, 1)}%`, background: CHART_COLORS[0] }} />
            </span>
            {r.note && <span className="mt-1 block text-xs text-text-faint">{r.note}</span>}
          </>
        );
        return (
          <li key={r.id}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(r.id)} className="-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-2 text-start transition-colors hover:bg-surface-raised">
                {body}
              </button>
            ) : (
              <div className="py-2">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One whole split into parts, e.g. the fleet: on rent / free / in repair. */
export function SplitBar({ parts, label }: { parts: Array<{ name: string; value: number; color: string }>; label: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.value}`).join(', ')}`} className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-surface-raised">
      {total > 0 &&
        parts
          .filter((p) => p.value > 0)
          .map((p) => <span key={p.name} title={`${p.name}: ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
    </div>
  );
}
