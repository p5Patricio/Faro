import { IconChartBar } from '@tabler/icons-react';
import { DataTable } from '../../../components/ui/DataTable.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { InfoLabel } from '../../../components/ui/Tooltip.tsx';
import { formatCount, formatNumber, formatShortDate, metricTone } from '../format.ts';
import { METRIC_COPY, formatPercent } from '../marketsCopy.ts';
import type { BacktestSummaryRow } from '../types.ts';
import { MetricLabel, SmallMetric } from './MarketPrimitives.tsx';

export function BacktestsPanel({
  rows,
  error,
  onRetry,
}: {
  rows: BacktestSummaryRow[];
  error?: string;
  onRetry: () => void;
}) {
  const latest = rows[0];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconChartBar aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Backtests</h2>
        </div>
        <span className="text-xs text-ink-muted">{rows.length}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !latest ? (
        <EmptyState
          icon={<IconChartBar aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin backtests persistidos"
          hint="El modelo se reentrena solo cada domingo."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[320px_minmax(0,1fr)] xl:items-start">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-2">
            <SmallMetric label={<MetricLabel term="result" />} value={formatPercent(latest.metrics?.total_return)} />
            <SmallMetric label={<MetricLabel term="worstDrop" />} value={formatPercent(latest.metrics?.max_drawdown)} />
            <SmallMetric label={<InfoLabel label="Profit factor" hint="Ganancia bruta ÷ pérdida bruta. > 1 = estrategia rentable." />} value={formatNumber(latest.metrics?.profit_factor)} />
            <SmallMetric label={<MetricLabel term="operations" />} value={formatCount(latest.metrics?.active_trade_count)} />
          </div>

          <DataTable
            ariaLabel="Backtests persistidos"
            rows={rows}
            getRowKey={(row, i) => row.id ?? row.name ?? String(i)}
            columns={[
              {
                key: 'modelo',
                header: 'Modelo',
                render: (row) => (
                  <span className="whitespace-nowrap text-ink">
                    {row.model?.name ?? 'Modelo'}:{row.model?.version ?? row.name ?? <MissingValue />}
                  </span>
                ),
              },
              { key: 'retorno', header: METRIC_COPY.result.label, numeric: true, render: (row) => <span className={metricTone(row.metrics?.total_return)}>{formatPercent(row.metrics?.total_return)}</span> },
              { key: 'dd', header: METRIC_COPY.worstDrop.label, numeric: true, render: (row) => formatPercent(row.metrics?.max_drawdown) },
              { key: 'pf', header: 'PF', numeric: true, render: (row) => formatNumber(row.metrics?.profit_factor) },
              { key: 'fecha', header: 'Fecha', numeric: true, priority: 'secondary', render: (row) => (row.created_at ? formatShortDate(row.created_at) : <MissingValue />) },
            ]}
          />
        </div>
      )}
    </section>
  );
}
