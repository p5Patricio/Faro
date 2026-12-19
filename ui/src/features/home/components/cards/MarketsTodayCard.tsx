import { useMemo } from 'react';
import { Link } from 'react-router';
import { IconChartLine } from '@tabler/icons-react';
import { MissingValue } from '../../../../components/ui/MissingData.tsx';
import { formatMarketQuote, formatSignedPctNumber, toneTextClass } from '../../format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { HomeMarketsOverviewResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

export function MarketsTodayCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomeMarketsOverviewResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<HomeMarketsOverviewResponse>(
    '/markets/overview',
    'No se pudo cargar el panorama de mercados.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const indexItems = useMemo(() => {
    const groups = data?.groups ?? [];
    const indexGroups = groups.filter((group) => group.key.toLowerCase().startsWith('indices'));
    const sourceGroups = indexGroups.length > 0 ? indexGroups : groups;
    return sourceGroups.flatMap((group) => group.items).slice(0, 6);
  }, [data?.groups]);

  const insufficient = !loading && !error && (!data || data.data_sufficient === false || indexItems.length === 0);
  const emptyReason = insufficient ? (data?.reason ?? 'Sin cotizaciones de índices disponibles por ahora.') : null;

  return (
    <DashboardCard
      title="Mercados hoy"
      icon={<IconChartLine aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Variación diaria de los principales índices bursátiles monitoreados."
      to="/panorama"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Link to="/macro" className="font-medium text-cobalt hover:underline">
            Ver indicadores macro
          </Link>
          <Link to="/mapa-de-calor" className="font-medium text-cobalt hover:underline">
            Mapa de calor
          </Link>
        </div>
      }
    >
      <ul className="space-y-2">
        {indexItems.map((item) => {
          const pct = formatSignedPctNumber(item.change_pct);
          return (
            <li
              key={item.ticker}
              className="flex items-center justify-between gap-2 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{item.name}</p>
                <p className="text-[11px] text-ink-muted">{item.ticker}</p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="font-semibold text-ink">
                  {Number.isFinite(item.last) ? (
                    formatMarketQuote(item.last, item.unit, item.currency)
                  ) : (
                    <MissingValue reason="Sin cotización" />
                  )}
                </p>
                <p className={`text-[11px] font-medium ${toneTextClass(pct.tone)}`}>
                  {Number.isFinite(item.change_pct) ? pct.text : <MissingValue reason="Sin variación diaria" />}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </DashboardCard>
  );
}
