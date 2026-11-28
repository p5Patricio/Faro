/*
 * Adapted from Rosen Charts — Horizontal Bar Chart (DIV)
 * Source: https://rosencharts.com/docs/bar-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/bar-charts/1_BarChartHorizontal_DIV.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { useState, type ReactNode } from 'react';
import { max, scaleLinear } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface HorizontalBarDatum {
  key: string;
  label: string;
  value: number;
  formattedValue?: string;
  /** Optional reference ceiling marker along the track (e.g. budget limit). */
  targetValue?: number;
  /** CSS color token (e.g. `var(--color-cat-vivienda)`). */
  color?: string;
  /** Optional custom accessible label node rendered in the left column. */
  labelNode?: ReactNode;
  /** Optional custom accessible metadata node rendered in the right column. */
  metaNode?: ReactNode;
}

export interface HorizontalBarChartProps {
  data: HorizontalBarDatum[];
  ariaLabel: string;
  /** Optional ceiling for the X domain (defaults to max datum/target value). */
  maxValue?: number;
  formatTick?: (value: number) => string;
  className?: string;
}

export function HorizontalBarChart({
  data,
  ariaLabel,
  maxValue,
  formatTick,
  className,
}: HorizontalBarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (data.length === 0) return null;

  const peak = Math.max(
    maxValue ?? 0,
    max(data.map((item) => Math.max(0, item.value, item.targetValue ?? 0))) ?? 0,
  );
  const upperDomain = peak > 0 ? peak : 1;

  const xScale = scaleLinear().domain([0, upperDomain]).range([0, 100]);
  const gridTicks = peak > 0 ? [0, upperDomain * 0.5, upperDomain] : [0];
  const hasMetaColumn = data.some((item) => item.metaNode !== undefined);
  const hoveredItem = hoveredKey ? data.find((item) => item.key === hoveredKey) ?? null : null;

  return (
    <div className={cn('space-y-1.5', className)} onMouseLeave={() => setHoveredKey(null)}>
      <div
        role="img"
        aria-label={ariaLabel}
        className="relative"
      >
        <div className="flex flex-col">
          {data.map((item) => {
            const safeValue = Math.max(0, item.value);
            const barWidth = xScale(safeValue);
            const targetPct =
              item.targetValue !== undefined && item.targetValue >= 0
                ? Math.min(100, xScale(item.targetValue))
                : null;
            const barColor = item.color ?? 'var(--color-cobalt)';
            const valueLabel = item.formattedValue ?? String(safeValue);

            return (
              <div
                key={item.key}
                onMouseEnter={() => setHoveredKey(item.key)}
                className={cn(
                  'grid items-center gap-3 border-b border-hairline/60 py-2.5 last:border-b-0',
                  hasMetaColumn
                    ? 'grid-cols-[minmax(110px,1.15fr)_minmax(80px,1fr)_auto]'
                    : 'grid-cols-[minmax(110px,1fr)_minmax(120px,1.5fr)]',
                )}
              >
                <div className="min-w-0">
                  {item.labelNode ?? (
                    <span className="block truncate text-sm font-medium text-ink" title={item.label}>
                      {item.label}
                    </span>
                  )}
                </div>

                <div className="relative h-5 w-full overflow-visible">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                  >
                    {gridTicks.map((tick, index) => (
                      <line
                        key={index}
                        x1={xScale(tick)}
                        x2={xScale(tick)}
                        y1={0}
                        y2={100}
                        stroke="var(--color-hairline)"
                        strokeOpacity={0.45}
                        strokeDasharray="4,4"
                        strokeWidth={0.75}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>

                  <div
                    title={`${item.label}: ${valueLabel}`}
                    className="relative top-1/2 h-2.5 -translate-y-1/2 rounded-r-md transition-opacity hover:opacity-85"
                    style={{
                      width: `${barWidth}%`,
                      minWidth: safeValue > 0 ? '3px' : '0px',
                      backgroundColor: barColor,
                    }}
                  />

                  {targetPct !== null ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 bottom-0.5 w-0.5 -translate-x-1/2 rounded-full bg-ink-secondary/70"
                      style={{ left: `${targetPct}%` }}
                    />
                  ) : null}
                </div>

                {hasMetaColumn ? <div className="text-right">{item.metaNode}</div> : null}
              </div>
            );
          })}
        </div>

        {hoveredItem ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute right-0 -top-2 z-20 -translate-y-full rounded-md border border-hairline bg-surface-2/95 px-2.5 py-1 text-xs shadow-md backdrop-blur-sm"
          >
            <p className="font-medium text-ink">{hoveredItem.label}</p>
            <p className="tabular-nums text-ink-secondary">
              {hoveredItem.formattedValue ?? String(hoveredItem.value)}
            </p>
          </div>
        ) : null}
      </div>

      {/* X-axis tick legend aligned beneath the bar track */}
      <div
        className={cn(
          'grid items-center gap-3 text-[11px] tabular-nums text-ink-muted',
          hasMetaColumn
            ? 'grid-cols-[minmax(110px,1.15fr)_minmax(80px,1fr)_auto]'
            : 'grid-cols-[minmax(110px,1fr)_minmax(120px,1.5fr)]',
        )}
      >
        <span aria-hidden="true" />
        <div className="relative h-4 w-full">
          {gridTicks.map((tick, index) => {
            const x = xScale(tick);
            const alignClass =
              index === 0 ? 'translate-x-0' : index === gridTicks.length - 1 ? '-translate-x-full' : '-translate-x-1/2';
            const text = formatTick ? formatTick(tick) : String(Math.round(tick));
            return (
              <span
                key={index}
                style={{ left: `${x}%` }}
                className={cn('absolute top-0 whitespace-nowrap', alignClass)}
              >
                {text}
              </span>
            );
          })}
        </div>
        {hasMetaColumn ? <span aria-hidden="true" className="invisible text-xs">$0.00</span> : null}
      </div>
    </div>
  );
}
