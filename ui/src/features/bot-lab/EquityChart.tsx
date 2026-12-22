import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { line as d3Line, scaleLinear } from 'd3';
import { formatShortDate } from '../finance/lib/format.ts';
import type { EquityPoint } from './api.ts';
import { money } from './styles.ts';

/** Same categorical slots as the simulator chart; holding is dashed so color is not the only cue. */
const SERIES = [
  { key: 'bot_cents', label: 'Bot', color: 'var(--color-cat-vivienda)', dash: undefined },
  { key: 'hold_cents', label: 'Comprar y mantener', color: 'var(--color-cat-alimentacion)', dash: '6 4' },
] as const;
const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 22, left: 8 };

export function EquityChart({ series }: { series: EquityPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(640);
  const boxRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!boxRef.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  }, []);
  const values = series.flatMap((point) => [point.bot_cents, point.hold_cents]);
  const y = scaleLinear().domain([Math.min(...values) * 0.98, Math.max(...values) * 1.02]).range([HEIGHT - PAD.bottom, PAD.top]);
  const x = scaleLinear().domain([0, series.length - 1]).range([PAD.left, width - PAD.right]);
  const index = Math.min(hover ?? series.length - 1, series.length - 1);
  const point = series[index];
  const first = formatShortDate(series[0].date);
  const last = formatShortDate(series[series.length - 1].date);
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(series.length - 1, Math.round(ratio * (series.length - 1)))));
  };
  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary" aria-label="Leyenda">
        {SERIES.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <svg width="18" height="4" aria-hidden="true">
              <line x1="0" x2="18" y1="2" y2="2" stroke={item.color} strokeWidth="2.5" strokeDasharray={item.dash} />
            </svg>
            {item.label}: <span className="font-medium tabular-nums text-ink">{money(point[item.key])}</span>
          </li>
        ))}
        <li className="text-ink-muted">{formatShortDate(point.date)}</li>
      </ul>
      <div ref={boxRef}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block h-56 w-full touch-pan-y"
          role="img"
          aria-label={`Valor del bot contra comprar y mantener, del ${first} al ${last}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {y.ticks(3).map((tick) => (
            <line key={tick} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-hairline" strokeDasharray="3 4" />
          ))}
          {SERIES.map((item) => (
            <path
              key={item.key}
              d={d3Line<EquityPoint>().x((_, i) => x(i)).y((p) => y(p[item.key]))(series) ?? ''}
              fill="none"
              stroke={item.color}
              strokeWidth={2}
              strokeDasharray={item.dash}
              strokeLinejoin="round"
            />
          ))}
          <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-ink-muted" opacity={0.5} />
          <text x={PAD.left} y={HEIGHT - 4} className="fill-ink-muted text-[11px]">{first}</text>
          <text x={width - PAD.right} y={HEIGHT - 4} textAnchor="end" className="fill-ink-muted text-[11px]">{last}</text>
        </svg>
      </div>
    </figure>
  );
}
