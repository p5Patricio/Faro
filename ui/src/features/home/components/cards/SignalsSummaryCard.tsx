import { useMemo } from 'react';
import { Link } from 'react-router';
import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { MissingValue } from '../../../../components/ui/MissingData.tsx';
import { actionLabel } from '../../../../lib/actionLabel.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { DashboardSignalItem, DashboardSignalsResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

function SignalList({
  heading,
  items,
  tone,
  emptyText,
}: {
  heading: string;
  items: DashboardSignalItem[];
  tone: 'good' | 'critical';
  emptyText: string;
}) {
  const pillClass =
    tone === 'good'
      ? 'bg-status-good/15 text-status-good'
      : 'bg-status-critical/15 text-status-critical';
  const barColor = tone === 'good' ? 'var(--color-status-good)' : 'var(--color-status-critical)';

  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        {tone === 'good' ? (
          <IconTrendingUp aria-hidden="true" size={14} stroke={1.75} className="text-status-good" />
        ) : (
          <IconTrendingDown aria-hidden="true" size={14} stroke={1.75} className="text-status-critical" />
        )}
        <span>{heading}</span>
      </h3>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-hairline/60 bg-inset/50 px-3 py-2 text-xs text-ink-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const confPct =
              item.confidence === null
                ? null
                : Math.min(100, Math.max(0, Math.round(item.confidence <= 1 ? item.confidence * 100 : item.confidence)));
            return (
              <li
                key={item.ticker}
                className="rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{item.ticker}</span>
                    <span className="ml-1.5 truncate text-ink-secondary">{item.name}</span>
                  </div>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${pillClass}`}>
                    {actionLabel(item.signal)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={`Confianza para ${item.ticker}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={confPct ?? undefined}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-inset"
                  >
                    {confPct !== null ? (
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${confPct}%`, backgroundColor: barColor }}
                      />
                    ) : null}
                  </div>
                  <span className="shrink-0 text-right text-[11px] tabular-nums text-ink-muted">
                    {confPct !== null ? `${confPct}%` : <MissingValue reason="Confianza no disponible" />}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SignalsSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<DashboardSignalsResponse>;
  className?: string;
} = {}) {
  const params = useMemo(() => ({ limit: 5 }), []);
  const internal = useHomeResource<DashboardSignalsResponse>(
    '/dashboard/signals',
    'No se pudieron cargar las señales de acciones.',
    params,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const insufficient = !loading && !error && (!data || !data.data_sufficient);
  const emptyReason = insufficient ? (data?.reason ?? 'Aún no hay predicciones disponibles.') : null;

  return (
    <DashboardCard
      title="Acciones con futuro y a descartar"
      icon={<IconTrendingUp aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Ranking del modelo con señales de compra (con futuro) y venta (a descartar) ordenadas por confianza."
      to="/mercados"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Señales generadas por el modelo cuantitativo</span>
          <Link to="/mapa-de-calor" className="font-medium text-cobalt hover:underline">
            Explorar mapa de calor
          </Link>
        </div>
      }
    >
      {!emptyReason && data ? (
        <div className="space-y-4">
          <SignalList
            heading="Acciones con futuro"
            items={(data.promising ?? []).slice(0, 5)}
            tone="good"
            emptyText="Sin acciones destacadas para compra en el último corte."
          />
          <SignalList
            heading="Acciones a descartar"
            items={(data.discard ?? []).slice(0, 5)}
            tone="critical"
            emptyText="Sin acciones señaladas para descartar en el último corte."
          />
        </div>
      ) : null}
    </DashboardCard>
  );
}
