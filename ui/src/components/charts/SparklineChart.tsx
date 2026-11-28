/*
 * Adapted from Rosen Charts — Line Chart Full
 * Source: https://rosencharts.com/docs/line-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/line-charts/8_LineChartFull.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { curveMonotoneX, extent, line as d3Line, scaleLinear } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface SparklineChartProps {
  /** Ordered numeric readings (oldest to newest) used strictly for visual plotting. */
  values: number[];
  /** Accessible summary describing the series and trend. */
  ariaLabel: string;
  /** CSS color token (e.g. `var(--color-status-good)`). */
  strokeColor?: string;
  className?: string;
}

export function SparklineChart({
  values,
  ariaLabel,
  strokeColor = 'var(--color-cobalt)',
  className,
}: SparklineChartProps) {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length < 2) {
    return (
      <div
        role="img"
        aria-label={ariaLabel}
        className={cn('flex h-8 w-24 items-center justify-center text-xs text-ink-muted', className)}
      >
        —
      </div>
    );
  }

  const [rawMin = 0, rawMax = 0] = extent(valid);
  const flat = rawMin === rawMax;
  const domainMin = flat ? rawMin - 1 : rawMin;
  const domainMax = flat ? rawMax + 1 : rawMax;

  const xScale = scaleLinear()
    .domain([0, valid.length - 1])
    .range([2, 98]);
  const yScale = scaleLinear().domain([domainMin, domainMax]).range([90, 10]);

  const pathGenerator = d3Line<number>()
    .x((_, index) => xScale(index))
    .y((value) => yScale(value))
    .curve(curveMonotoneX);

  const pathData = pathGenerator(valid);
  if (!pathData) return null;

  return (
    <div className={cn('relative h-8 w-24 shrink-0', className)}>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
      >
        <path
          d={pathData}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}
