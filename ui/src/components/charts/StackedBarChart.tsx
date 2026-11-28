/*
 * Adapted from Rosen Charts — Thin Breakdown Bar Chart
 * Source: https://rosencharts.com/docs/bar-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/bar-charts/5_BarChartThinBreakdown.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { scaleLinear } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface StackedBarSegment {
  key: string;
  label: string;
  value: number;
  /** CSS color token (e.g. `var(--color-status-good)`). */
  color: string;
}

export interface StackedBarChartProps {
  segments: StackedBarSegment[];
  ariaLabel: string;
  barHeight?: number;
  className?: string;
}

export function StackedBarChart({
  segments,
  ariaLabel,
  barHeight = 10,
  className,
}: StackedBarChartProps) {
  const nonZero = segments.filter((segment) => segment.value > 0);
  const total = nonZero.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) return null;

  const widthScale = scaleLinear().domain([0, total]).range([0, 100]);

  return (
    <div role="img" aria-label={ariaLabel} className={cn('space-y-2', className)}>
      <div
        className="flex w-full gap-0.5 overflow-hidden rounded-full bg-inset"
        style={{ height: `${barHeight}px` }}
      >
        {nonZero.map((segment) => {
          const pct = widthScale(segment.value);
          return (
            <div
              key={segment.key}
              title={`${segment.label}: ${segment.value}`}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{
                width: `${pct}%`,
                backgroundColor: segment.color,
              }}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
        {segments.map((segment) => (
          <span key={segment.key} className="inline-flex items-center gap-1.5 tabular-nums">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: segment.color }}
            />
            <span>{segment.label}:</span>
            <strong className="font-medium text-ink">{segment.value}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
