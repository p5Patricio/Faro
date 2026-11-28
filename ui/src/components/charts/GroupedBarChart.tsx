/*
 * Adapted from Rosen Charts — Multi Vertical Bar Chart (DIV)
 * Source: https://rosencharts.com/docs/bar-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/bar-charts/11_BarChartMultiVertical_DIV.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import type { CSSProperties } from 'react';
import { max, scaleBand, scaleLinear } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface GroupedBarDatum {
  key: string;
  values: number[];
  formattedValues?: string[];
}

export interface GroupedBarChartProps {
  data: GroupedBarDatum[];
  seriesLabels: string[];
  /** CSS color tokens, one per series. */
  seriesColors: string[];
  ariaLabel: string;
  heightClassName?: string;
  className?: string;
}

const GAP_PCT = 8;

export function GroupedBarChart({
  data,
  seriesLabels,
  seriesColors,
  ariaLabel,
  heightClassName = 'h-32',
  className,
}: GroupedBarChartProps) {
  if (data.length === 0) return null;

  const numBars = Math.max(1, data[0].values.length);
  const peak = max(data.flatMap((entry) => entry.values)) ?? 0;
  const upperDomain = peak > 0 ? peak : 1;

  const xScale = scaleBand()
    .domain(data.map((entry) => entry.key))
    .range([0, 100])
    .padding(data.length === 1 ? 0.45 : 0.32);

  const yScale = scaleLinear().domain([0, upperDomain]).range([100, 0]);
  const gridTicks = [0, upperDomain * 0.5, upperDomain];

  return (
    <div role="img" aria-label={ariaLabel} className={cn('space-y-2', className)}>
      <div
        className={cn('relative w-full', heightClassName)}
        style={
          {
            '--marginTop': '6px',
            '--marginBottom': '24px',
          } as CSSProperties
        }
      >
        <div className="absolute inset-0 h-[calc(100%-var(--marginTop)-var(--marginBottom))] translate-y-[var(--marginTop)] overflow-visible">
          <svg
            aria-hidden="true"
            className="h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {gridTicks.map((tick, index) => (
              <g key={index} transform={`translate(0,${yScale(tick)})`}>
                <line
                  x1={0}
                  x2={100}
                  stroke="var(--color-hairline)"
                  strokeOpacity={0.5}
                  strokeDasharray="4,4"
                  strokeWidth={0.75}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
          </svg>

          {data.map((entry) => {
            const groupLeft = xScale(entry.key) ?? 0;
            const groupWidth = xScale.bandwidth();
            const barWidth = (100 - GAP_PCT * (numBars - 1)) / numBars;

            return (
              <div
                key={entry.key}
                className="absolute top-0 h-full"
                style={{ left: `${groupLeft}%`, width: `${groupWidth}%` }}
              >
                {entry.values.map((value, barIndex) => {
                  const safeValue = Math.max(0, value);
                  const barHeight = 100 - yScale(safeValue);
                  const barLeft = barIndex * (barWidth + GAP_PCT);
                  const seriesName = seriesLabels[barIndex] ?? `Serie ${barIndex + 1}`;
                  const valueText = entry.formattedValues?.[barIndex] ?? String(safeValue);

                  return (
                    <div
                      key={barIndex}
                      title={`${entry.key} — ${seriesName}: ${valueText}`}
                      className="absolute bottom-0 rounded-t transition-opacity hover:opacity-85"
                      style={{
                        left: `${barLeft}%`,
                        width: `${barWidth}%`,
                        height: `${barHeight}%`,
                        minHeight: safeValue > 0 ? '2px' : '0px',
                        backgroundColor: seriesColors[barIndex % seriesColors.length],
                      }}
                    />
                  );
                })}

                <div className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-muted">
                  {entry.key}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {seriesLabels.map((label, index) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: seriesColors[index % seriesColors.length] }}
            />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
