/*
 * Adapted from Rosen Charts — Area Chart Gradient
 * Source: https://rosencharts.com/docs/area-charts
 * Reference: https://github.com/Filsommer/rosencharts/blob/main/area-charts/3_AreaChartGradient.tsx
 * Copyright (c) 2025 Filipe Sommer — MIT License
 */
import { useId, useState, type CSSProperties } from 'react';
import { area as d3Area, curveMonotoneX, extent, line as d3Line, scaleLinear } from 'd3';
import { cn } from '../../lib/cn.ts';

export interface AreaChartDatum {
  /** Axis and tooltip label (e.g. formatted date). */
  label: string;
  value: number;
  formattedValue?: string;
}

export interface AreaChartProps {
  data: AreaChartDatum[];
  ariaLabel: string;
  /** CSS color token (e.g. `var(--color-beam)`). */
  color?: string;
  heightClassName?: string;
  showEndDot?: boolean;
  className?: string;
}

function selectTickIndices(length: number, maxTicks = 4): number[] {
  if (length <= 0) return [];
  if (length <= maxTicks) return Array.from({ length }, (_, index) => index);
  const indices = new Set<number>([0, length - 1]);
  const steps = maxTicks - 1;
  for (let step = 1; step < steps; step++) {
    indices.add(Math.round((step / steps) * (length - 1)));
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export function AreaChart({
  data,
  ariaLabel,
  color = 'var(--color-beam)',
  heightClassName = 'h-36',
  showEndDot = true,
  className,
}: AreaChartProps) {
  const idPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const valid = data.filter((item) => Number.isFinite(item.value));
  if (valid.length < 2) return null;

  const values = valid.map((item) => item.value);
  const [rawMin = 0, rawMax = 0] = extent(values);
  const flat = rawMin === rawMax;
  const domainMin = flat ? rawMin - 1 : rawMin;
  const domainMax = flat ? rawMax + 1 : rawMax;

  const xScale = scaleLinear()
    .domain([0, valid.length - 1])
    .range([0, 100]);
  const yScale = scaleLinear().domain([domainMin, domainMax]).range([90, 12]);

  const lineGenerator = d3Line<AreaChartDatum>()
    .x((_, index) => xScale(index))
    .y((item) => yScale(item.value))
    .curve(curveMonotoneX);

  const areaGenerator = d3Area<AreaChartDatum>()
    .x((_, index) => xScale(index))
    .y0(100)
    .y1((item) => yScale(item.value))
    .curve(curveMonotoneX);

  const linePath = lineGenerator(valid);
  const areaPath = areaGenerator(valid);
  if (!linePath || !areaPath) return null;

  const gridYs = [12, 51, 90];
  const tickIndices = selectTickIndices(valid.length, 4);
  const lastIndex = valid.length - 1;
  const lastY = yScale(valid[lastIndex].value);
  const activeDatum = hoveredIndex !== null ? valid[hoveredIndex] : null;
  const activeX = hoveredIndex !== null ? xScale(hoveredIndex) : 0;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn('relative w-full', heightClassName, className)}
      style={
        {
          '--marginTop': '4px',
          '--marginBottom': '22px',
        } as CSSProperties
      }
      onMouseLeave={() => setHoveredIndex(null)}
    >
      <div className="absolute inset-0 h-[calc(100%-var(--marginTop)-var(--marginBottom))] translate-y-[var(--marginTop)] overflow-visible">
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
        >
          <defs>
            <linearGradient id={`${idPrefix}-area-gradient`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          {gridYs.map((y) => (
            <line
              key={y}
              x1={0}
              x2={100}
              y1={y}
              y2={y}
              stroke="var(--color-hairline)"
              strokeOpacity={0.5}
              strokeDasharray="4,4"
              strokeWidth={0.75}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          <path d={areaPath} fill={`url(#${idPrefix}-area-gradient)`} />
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />

          {hoveredIndex !== null ? (
            <line
              x1={activeX}
              x2={activeX}
              y1={0}
              y2={100}
              stroke="var(--color-hairline)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {valid.map((item, index) => {
            const currX = xScale(index);
            const prevX = index > 0 ? xScale(index - 1) : currX;
            const nextX = index < lastIndex ? xScale(index + 1) : currX;
            const leftBound = index === 0 ? 0 : (prevX + currX) / 2;
            const rightBound = index === lastIndex ? 100 : (currX + nextX) / 2;
            return (
              <rect
                key={`${item.label}-${index}`}
                x={leftBound}
                y={0}
                width={Math.max(0, rightBound - leftBound)}
                height={100}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(index)}
              >
                <title>
                  {item.label}: {item.formattedValue ?? String(item.value)}
                </title>
              </rect>
            );
          })}
        </svg>

        {showEndDot ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface"
            style={{
              left: '100%',
              top: `${lastY}%`,
              backgroundColor: color,
            }}
          />
        ) : null}

        {activeDatum && hoveredIndex !== null ? (
          <div
            role="tooltip"
            className={cn(
              'pointer-events-none absolute top-1 z-20 rounded-md border border-hairline bg-surface-2/95 px-2 py-1 text-xs shadow-md backdrop-blur-sm whitespace-nowrap',
              activeX > 65 ? '-translate-x-full' : activeX < 25 ? 'translate-x-0' : '-translate-x-1/2',
            )}
            style={{ left: `${activeX}%` }}
          >
            <p className="font-medium text-ink">{activeDatum.label}</p>
            <p className="tabular-nums text-ink-secondary">
              {activeDatum.formattedValue ?? String(activeDatum.value)}
            </p>
          </div>
        ) : null}

        {tickIndices.map((index) => {
          const x = xScale(index);
          const alignClass =
            index === 0 ? 'translate-x-0' : index === lastIndex ? '-translate-x-full' : '-translate-x-1/2';
          return (
            <span
              key={`${valid[index].label}-${index}`}
              style={{ left: `${x}%` }}
              className={cn(
                'absolute top-full mt-1.5 whitespace-nowrap text-[11px] text-ink-muted',
                alignClass,
              )}
            >
              {valid[index].label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
