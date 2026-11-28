/*
 * Adapted from Rosen Charts — Donut Chart with Center Text
 * Source: https://rosencharts.com/docs/pie-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/pie-charts/5_DonutChartCenterText.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { useId } from 'react';
import { arc, pie, type PieArcDatum } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface DonutDatum {
  name: string;
  value: number;
  formattedValue?: string;
}

export interface DonutChartProps {
  data: DonutDatum[];
  /** CSS color tokens for each slice. */
  colors?: string[];
  centerLabel?: string;
  centerValue?: string;
  ariaLabel: string;
  className?: string;
}

const DEFAULT_TOKEN_COLORS = [
  'var(--color-cat-vivienda)',
  'var(--color-cat-transporte)',
  'var(--color-beam)',
  'var(--color-cat-personales)',
  'var(--color-cat-alimentacion)',
  'var(--color-cat-salud)',
];

export function DonutChart({
  data,
  colors = DEFAULT_TOKEN_COLORS,
  centerLabel,
  centerValue,
  ariaLabel,
  className,
}: DonutChartProps) {
  const idPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const positive = data.filter((item) => item.value > 0);
  if (positive.length === 0) return null;

  const radius = 100;
  const innerRadius = radius / 1.625;
  const padAngle = positive.length > 1 ? 0.03 : 0;

  const pieLayout = pie<DonutDatum>()
    .value((d) => d.value)
    .sort(null)
    .padAngle(padAngle);

  const arcGenerator = arc<PieArcDatum<DonutDatum>>()
    .innerRadius(innerRadius)
    .outerRadius(radius)
    .cornerRadius(4);

  const arcs = pieLayout(positive);

  return (
    <div className={cn('relative mx-auto h-36 w-36 shrink-0', className)}>
      {centerLabel || centerValue ? (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {centerLabel ? <span className="text-[11px] text-ink-muted">{centerLabel}</span> : null}
          {centerValue ? <span className="text-sm font-semibold tabular-nums text-ink">{centerValue}</span> : null}
        </div>
      ) : null}

      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`-${radius + 4} -${radius + 4} ${(radius + 4) * 2} ${(radius + 4) * 2}`}
        className="h-full w-full overflow-visible"
      >
        <defs>
          {arcs.map((_, index) => (
            <linearGradient key={index} id={`${idPrefix}-slice-${index}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={colors[index % colors.length]} stopOpacity={0.96} />
              <stop offset="100%" stopColor={colors[index % colors.length]} stopOpacity={0.78} />
            </linearGradient>
          ))}
        </defs>

        {arcs.map((slice, index) => {
          const path = arcGenerator(slice);
          if (!path) return null;
          return (
            <path
              key={slice.data.name}
              d={path}
              fill={`url(#${idPrefix}-slice-${index})`}
              stroke="var(--color-surface)"
              strokeWidth={2}
            >
              <title>
                {slice.data.name}: {slice.data.formattedValue ?? String(slice.data.value)}
              </title>
            </path>
          );
        })}
      </svg>
    </div>
  );
}
