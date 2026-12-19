import { useMemo } from 'react';
import { IconCurrencyBitcoin } from '@tabler/icons-react';
import { SparklineChart } from '../../../../components/charts/SparklineChart.tsx';
import { DataBadge } from '../../../../components/ui/DataBadge.tsx';
import { formatDecimalPrice, formatSignedPctString, toneTextClass } from '../../format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { DashboardCryptoResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

export function CryptoSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<DashboardCryptoResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<DashboardCryptoResponse>(
    '/dashboard/crypto',
    'No se pudieron cargar las criptomonedas.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const latestPriceAsOf = useMemo(() => {
    let bestMs = -Infinity;
    let bestIso: string | null = null;
    for (const coin of data?.items ?? []) {
      if (!coin.as_of) continue;
      const ms = Date.parse(coin.as_of);
      if (!Number.isNaN(ms) && ms > bestMs) {
        bestMs = ms;
        bestIso = coin.as_of;
      }
    }
    return bestIso;
  }, [data?.items]);

  const insufficient = !loading && !error && (!data || !data.data_sufficient);
  const emptyReason = insufficient ? (data?.reason ?? 'Aún no hay precios de criptomonedas disponibles.') : null;

  return (
    <DashboardCard
      title="Criptomonedas"
      icon={<IconCurrencyBitcoin aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Último precio, variación de 1 y 7 días, y tendencia reciente de criptoactivos."
      to="/mercados"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {!emptyReason && data ? (
        <div className="space-y-2.5">
          <DataBadge source="Precios" timestamp={latestPriceAsOf} staleAfterHours={24} />
          <ul className="space-y-2.5">
          {(data.items ?? []).map((coin) => {
            const d1 = formatSignedPctString(coin.change_1d_pct);
            const d7 = formatSignedPctString(coin.change_7d_pct);
            const sparkValues = coin.sparkline.map((point) => Number(point)).filter((num) => Number.isFinite(num));
            const trendTone = d7.tone !== 'neutral' ? d7.tone : d1.tone;
            const strokeColor =
              trendTone === 'good'
                ? 'var(--color-status-good)'
                : trendTone === 'critical'
                  ? 'var(--color-status-critical)'
                  : 'var(--color-cobalt)';

            return (
              <li
                key={coin.ticker}
                className="flex items-center justify-between gap-3 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">{coin.ticker}</p>
                  <p className="truncate text-[11px] text-ink-muted">{coin.name}</p>
                  <p className="mt-0.5 text-xs font-medium tabular-nums text-ink">
                    {formatDecimalPrice(coin.last_close)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <SparklineChart
                    values={sparkValues}
                    strokeColor={strokeColor}
                    ariaLabel={`Tendencia reciente de ${coin.name} (${coin.ticker}): 1d ${d1.text}, 7d ${d7.text}`}
                    className="h-8 w-20"
                  />
                  <div className="text-right text-[11px] tabular-nums">
                    <p className={toneTextClass(d1.tone)}>1d {d1.text}</p>
                    <p className={toneTextClass(d7.tone)}>7d {d7.text}</p>
                  </div>
                </div>
              </li>
            );
          })}
          </ul>
        </div>
      ) : null}
    </DashboardCard>
  );
}
