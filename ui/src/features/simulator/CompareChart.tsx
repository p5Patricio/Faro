import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { line as d3Line, scaleLinear } from 'd3';
import { BASE_CURRENCY, formatCents } from '../finance/lib/format.ts';
import type { SimPoint } from './api.ts';

/** The three series, in the validated categorical order (slots 1-3). */
const COMPARE_SERIES = [
  { key: 'value_cents', label: 'Tu simulación', color: 'var(--color-cat-vivienda)' },
  { key: '^GSPC', label: 'Mismo dinero en el S&P 500', color: 'var(--color-cat-alimentacion)' },
  { key: '^MXX', label: 'Mismo dinero en el IPC', color: 'var(--color-cat-transporte)' },
] as const;

const MIN_WIDTH = 320;
const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 22, left: 8 };

const dayLabel = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
const label = (iso: string) => dayLabel.format(new Date(`${iso}T00:00:00Z`));

/** Portfolio value against the same money in two indices, one shared MXN axis. */
export function CompareChart({ series }: { series: SimPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(640);
  const boxRef = useRef<HTMLDivElement>(null);
  const plotted = series.length >= 2;
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(MIN_WIDTH, Math.round(entry.contentRect.width))));
    observer.observe(box);
    return () => observer.disconnect();
  }, [plotted]);
  if (!plotted) {
    return <p className="text-sm text-ink-secondary">La gráfica aparece cuando haya al menos dos días de precios.</p>;
  }
  const values = series.flatMap((point) => COMPARE_SERIES.map((item) => point[item.key]));
  const y = scaleLinear()
    .domain([Math.min(...values) * 0.98, Math.max(...values) * 1.02])
    .range([HEIGHT - PAD.bottom, PAD.top]);
  const x = scaleLinear().domain([0, series.length - 1]).range([PAD.left, width - PAD.right]);
  const index = hover ?? series.length - 1;
  const point = series[index];

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(series.length - 1, Math.round(ratio * (series.length - 1)))));
  };

  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary" aria-label="Leyenda">
        {COMPARE_SERIES.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-0.5 w-4 rounded" style={{ background: item.color }} />
            {item.label}: <span className="font-medium tabular-nums text-ink">{formatCents(point[item.key], BASE_CURRENCY)}</span>
          </li>
        ))}
        <li className="text-ink-muted">{label(point.date)}</li>
      </ul>
      <div ref={boxRef}>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block h-56 w-full touch-pan-y"
        role="img"
        aria-label={`Valor de tu simulación contra el S&P 500 y el IPC del ${label(series[0].date)} al ${label(series[series.length - 1].date)}`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {y.ticks(3).map((tick) => (
          <line key={tick} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-hairline" strokeDasharray="3 4" />
        ))}
        {COMPARE_SERIES.map((item) => (
          <path
            key={item.key}
            d={d3Line<SimPoint>().x((_, i) => x(i)).y((p) => y(p[item.key]))(series) ?? ''}
            fill="none"
            stroke={item.color}
            strokeWidth={item.key === 'value_cents' ? 2.5 : 2}
            strokeLinejoin="round"
          />
        ))}
        <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-ink-muted" strokeWidth={1} opacity={0.5} />
        {COMPARE_SERIES.map((item) => (
          <circle key={item.key} cx={x(index)} cy={y(point[item.key])} r={4} fill={item.color} className="stroke-surface" strokeWidth={2} />
        ))}
        <text x={PAD.left} y={HEIGHT - 4} className="fill-ink-muted text-[11px]">{label(series[0].date)}</text>
        <text x={width - PAD.right} y={HEIGHT - 4} textAnchor="end" className="fill-ink-muted text-[11px]">
          {label(series[series.length - 1].date)}
        </text>
      </svg>
      </div>
    </figure>
  );
}
