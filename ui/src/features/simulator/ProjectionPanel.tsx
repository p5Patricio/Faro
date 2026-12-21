import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { area as d3Area, line as d3Line, scaleLinear } from 'd3';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { cn } from '../../lib/cn.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { BASE_CURRENCY, formatCents, formatShortDate } from '../finance/lib/format.ts';
import { getProjection, type SimProjection } from './api.ts';

const HORIZONS = [1, 3, 5, 10];
const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 22, left: 8 };
const COLOR = 'var(--color-cat-vivienda)';
const money = (cents: number) => formatCents(cents, BASE_CURRENCY);
type Point = NonNullable<SimProjection['points']>[number];

const monthLabel = (month: number) =>
  month === 0 ? 'Hoy' : month % 12 === 0 ? `${month / 12} ${month === 12 ? 'año' : 'años'}` : `${month} meses`;

function BandChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(640);
  const boxRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const x = scaleLinear().domain([0, points.length - 1]).range([PAD.left, width - PAD.right]);
  const y = scaleLinear()
    .domain([Math.min(...points.map((p) => p.p10)) * 0.97, Math.max(...points.map((p) => p.p90)) * 1.03])
    .range([HEIGHT - PAD.bottom, PAD.top]);
  const index = hover ?? points.length - 1;
  const point = points[index];
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))));
  };

  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary" aria-label="Leyenda del rango">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm opacity-25" style={{ background: COLOR }} />
          8 de cada 10 escenarios: <span className="font-medium tabular-nums text-ink">{money(point.p10)} a {money(point.p90)}</span>
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-0.5 w-4 rounded" style={{ background: COLOR }} />
          Escenario de en medio: <span className="font-medium tabular-nums text-ink">{money(point.p50)}</span>
        </li>
        <li className="text-ink-muted">{monthLabel(point.month)}</li>
      </ul>
      <div ref={boxRef}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block h-56 w-full touch-pan-y"
          role="img"
          aria-label={`Rango posible: en ${monthLabel(points[points.length - 1].month)}, entre ${money(points[points.length - 1].p10)} y ${money(points[points.length - 1].p90)}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {y.ticks(3).map((tick) => (
            <line key={tick} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-hairline" strokeDasharray="3 4" />
          ))}
          <path d={d3Area<Point>().x((_, i) => x(i)).y0((p) => y(p.p10)).y1((p) => y(p.p90))(points) ?? ''} fill={COLOR} className="opacity-20 dark:opacity-35" />
          <path d={d3Line<Point>().x((_, i) => x(i)).y((p) => y(p.p50))(points) ?? ''} fill="none" stroke={COLOR} strokeWidth={2.5} />
          <line x1={x(index)} x2={x(index)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-ink-muted" opacity={0.5} />
          <circle cx={x(index)} cy={y(point.p50)} r={4} fill={COLOR} className="stroke-surface" strokeWidth={2} />
          <text x={PAD.left} y={HEIGHT - 4} className="fill-ink-muted text-[11px]">Hoy</text>
          <text x={width - PAD.right} y={HEIGHT - 4} textAnchor="end" className="fill-ink-muted text-[11px]">
            {monthLabel(points[points.length - 1].month)}
          </text>
        </svg>
      </div>
    </figure>
  );
}

/** Possible range of the current mix, replaying real past returns. Never a forecast. */
export function ProjectionPanel({ portfolioId }: { portfolioId: string }) {
  const [years, setYears] = useState(3);
  const query = useQuery({
    queryKey: queryKeys.simulator.projection(portfolioId, years),
    queryFn: () => getProjection(portfolioId, years),
  });
  const data = query.data;
  return (
    <Panel
      title="Rango posible a futuro (no es predicción)"
      actions={
        <div className="flex gap-1" role="group" aria-label="Horizonte">
          {HORIZONS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === years}
              onClick={() => setYears(value)}
              className={cn('rounded-md px-2 py-1 text-xs focus-ring', value === years ? 'bg-cobalt/10 text-cobalt' : 'text-ink-secondary hover:text-ink')}
            >
              {value} {value === 1 ? 'año' : 'años'}
            </button>
          ))}
        </div>
      }
    >
      {query.isLoading ? (
        <SkeletonLines rows={4} />
      ) : query.error ? (
        <p role="alert" className="text-sm text-status-critical">{apiErrorDetail(query.error, 'No se pudo calcular el rango.')}</p>
      ) : data && !data.data_sufficient ? (
        <p className="text-sm text-ink-secondary">{data.reason}</p>
      ) : data?.points ? (
        <div className="space-y-3">
          <BandChart points={data.points} />
          <p className="text-xs text-ink-muted">
            {data.note} Usa {data.history_days} días de precios reales desde el {formatShortDate(data.history_from!)}; si ese periodo fue
            muy bueno o muy malo, el rango sale igual de optimista o pesimista.
          </p>
        </div>
      ) : null}
    </Panel>
  );
}
