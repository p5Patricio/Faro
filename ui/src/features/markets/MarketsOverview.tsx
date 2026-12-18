import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconClock,
  IconMinus,
  IconWorld,
} from '@tabler/icons-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { cn } from '../../lib/cn.ts';
import { parseDateValue } from '../finance/lib/format.ts';
import { MarketFlags } from './MarketFlags.tsx';
import type { MarketItem } from './types.ts';
import { useMarketsOverview } from './useMarketsOverview.ts';

const NUMBER_FORMAT = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DAY_FORMAT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const TIMESTAMP_FORMAT = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
const MISSING = '—';

function formatLast(item: MarketItem): string {
  if (!Number.isFinite(item.last)) return MISSING;
  if (item.unit === 'percent') return `${NUMBER_FORMAT.format(item.last)}%`;
  if (item.unit === 'price' && item.currency) {
    try {
      return new Intl.NumberFormat('es-MX', { style: 'currency', currency: item.currency }).format(item.last);
    } catch {
      return NUMBER_FORMAT.format(item.last); // not a valid ISO currency code
    }
  }
  return NUMBER_FORMAT.format(item.last);
}

/** `as_of` is a date-only value: parse it as a LOCAL day so it never slips to the previous day. */
function formatDay(value: string): string {
  const date = parseDateValue(value);
  return Number.isNaN(date.getTime()) ? value : DAY_FORMAT.format(date);
}

function formatTimestamp(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : TIMESTAMP_FORMAT.format(date);
}

/** Direction comes from the sign, an arrow and the colour -- never the colour alone. */
function ChangeIndicator({ value }: { value: number }) {
  if (!Number.isFinite(value)) return <span className="text-sm text-ink-muted">{MISSING}</span>;
  const rounded = Math.round(value * 100) / 100;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  const Icon = rounded > 0 ? IconArrowUp : rounded < 0 ? IconArrowDown : IconMinus;
  const tone = rounded > 0 ? 'text-status-good' : rounded < 0 ? 'text-status-critical' : 'text-ink-muted';
  return (
    <span className={cn('inline-flex items-center gap-1 text-sm font-medium tabular-nums', tone)}>
      <Icon aria-hidden="true" size={14} stroke={1.75} />
      {`${sign}${NUMBER_FORMAT.format(Math.abs(rounded))}%`}
    </span>
  );
}

function MarketCard({ item }: { item: MarketItem }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-hairline/70 bg-inset p-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <MarketFlags ticker={item.ticker} />
          <p className="min-w-0 truncate text-sm font-medium text-ink" title={item.name}>
            {item.name}
          </p>
        </div>
        <p className="font-mono text-xs text-ink-muted">{item.ticker}</p>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-lg font-semibold tabular-nums text-ink">{formatLast(item)}</span>
        <ChangeIndicator value={item.change_pct} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <time dateTime={item.as_of}>{formatDay(item.as_of)}</time>
        {item.stale ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-status-warning/40 bg-status-warning/10 px-2 py-0.5 text-status-warning">
            <IconClock aria-hidden="true" size={12} stroke={1.75} />
            Desactualizado
          </span>
        ) : null}
      </div>
    </li>
  );
}

function LoadingState() {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">Cargando panorama de mercados…</span>
      <SkeletonLines rows={2} className="w-48" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-48 rounded-lg border border-hairline/60 bg-inset" />
        ))}
      </div>
    </div>
  );
}

/**
 * "Panorama" view: indices, rates, commodities and crypto grouped as card
 * grids, fed by `GET /markets/overview`. Owns the fetch via
 * `useMarketsOverview` (same container shape as `HeatmapDashboard`).
 */
export function MarketsOverview() {
  const { data, loading, error, refetch } = useMarketsOverview();
  const groups = (data?.groups ?? []).filter((group) => group.items.length > 0);
  const updatedAt = data ? formatTimestamp(data.as_of) : null;

  return (
    <Panel
      title="Panorama de mercados"
      icon={<IconWorld aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      actions={updatedAt ? <span className="text-xs text-ink-muted">Actualizado: {updatedAt}</span> : null}
    >
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <EmptyState
          variant="error"
          icon={<IconWorld aria-hidden="true" size={24} stroke={1.75} />}
          title={error}
          onRetry={() => void refetch()}
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<IconWorld aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin datos de mercado para mostrar."
        />
      ) : (
        <div className="space-y-5">
          {data?.is_demo ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-status-warning/50 bg-status-warning/10 px-3 py-2.5 text-sm font-semibold text-ink"
            >
              <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="shrink-0 text-status-warning" />
              Datos de demostración, no son reales
            </div>
          ) : null}

          <div className="columns-1 gap-5 md:columns-2 xl:columns-3 2xl:columns-4">
            {groups.map((group) => (
              <div key={group.key} className="mb-5 break-inside-avoid">
                <section
                  aria-labelledby={`markets-group-${group.key}`}
                  className="flex flex-col gap-2.5 rounded-xl border border-hairline/50 bg-surface-2/25 p-3.5"
                >
                  <h3
                    id={`markets-group-${group.key}`}
                    className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary"
                  >
                    <MarketFlags groupKey={group.key} />
                    {group.label}
                  </h3>
                  <ul className="grid grid-cols-1 gap-3">
                    {group.items.map((item) => (
                      <MarketCard key={item.ticker} item={item} />
                    ))}
                  </ul>
                </section>
              </div>
            ))}
          </div>

          <p className="text-xs text-ink-muted">Información con fines informativos; no es asesoría de inversión.</p>
        </div>
      )}
    </Panel>
  );
}
