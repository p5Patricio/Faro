import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { IconWallet } from '@tabler/icons-react';
import { GroupedBarChart } from '../../../../components/charts/GroupedBarChart.tsx';
import { MissingValue } from '../../../../components/ui/MissingData.tsx';
import { BASE_CURRENCY, formatCents, formatMonth } from '../../../finance/lib/format.ts';
import { useFinanceSpace } from '../../../finance/space.ts';
import { formatShortMonthEs } from '../../format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { FinanceHistoryMonth, HomeFinanceSummaryResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

function isHistoryMonthArray(value: HomeFinanceSummaryResponse['history']): value is FinanceHistoryMonth[] {
  return Array.isArray(value);
}

export function FinanceSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomeFinanceSummaryResponse>;
  className?: string;
} = {}) {
  const navigate = useNavigate();
  const currentMonth = useMemo(() => formatMonth(), []);
  const { space, name: spaceName } = useFinanceSpace();
  const params = useMemo(() => ({ month: currentMonth, space }), [currentMonth, space]);
  const internal = useHomeResource<HomeFinanceSummaryResponse>(
    '/finance/summary',
    'No se pudo cargar el resumen financiero.',
    params,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const summary = data?.monthly_summary;
  const insufficient =
    !loading &&
    !error &&
    (!data || data.data_sufficient === false || !summary || !summary.data_sufficient);
  const emptyReason = insufficient
    ? (data?.reason ?? 'Todavía no hay transacciones registradas este mes para resumir tus finanzas.')
    : null;

  const spendingCents: number | null = summary
    ? (summary.spending_cents ?? summary.expense_cents ?? null)
    : null;

  const chartData = useMemo(() => {
    if (!data || !summary) return [];
    if (isHistoryMonthArray(data.history) && data.history.length > 0) {
      return data.history.flatMap((entry) => {
        const expCents = entry.spending_cents ?? entry.expense_cents;
        if (entry.income_cents == null || expCents == null) return [];
        return [
          {
            key: formatShortMonthEs(entry.month),
            values: [entry.income_cents, expCents],
            formattedValues: [formatCents(entry.income_cents, BASE_CURRENCY), formatCents(expCents, BASE_CURRENCY)],
          },
        ];
      });
    }
    if (summary.income_cents == null || spendingCents === null) return [];
    return [
      {
        key: formatShortMonthEs(data.month),
        values: [summary.income_cents, spendingCents],
        formattedValues: [
          formatCents(summary.income_cents, BASE_CURRENCY),
          formatCents(spendingCents, BASE_CURRENCY),
        ],
      },
    ];
  }, [data, summary, spendingCents]);

  return (
    <DashboardCard
      title={spaceName ?? 'Mis finanzas'}
      icon={<IconWallet aria-hidden="true" size={18} stroke={1.75} />}
      tooltip={`Resumen del mes actual en el espacio «${spaceName ?? 'Mis finanzas'}»: ingresos, gastos, ahorro y tasa de ahorro.`}
      to="/finanzas"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      emptyAction={
        <button
          type="button"
          onClick={() => navigate('/finanzas')}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-xs font-medium text-cobalt transition hover:bg-cobalt/15 focus-ring touch-target"
        >
          + Nueva transacción
        </button>
      }
      className={className}
    >
      {!emptyReason && summary ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Ingresos</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-status-good">
                {summary.income_cents != null ? formatCents(summary.income_cents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Gastos</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {spendingCents !== null ? formatCents(spendingCents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Ahorrado</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-beam">
                {summary.saved_cents != null ? formatCents(summary.saved_cents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Tasa de ahorro</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {summary.savings_rate_pct != null && Number.isFinite(summary.savings_rate_pct) ? (
                  `${summary.savings_rate_pct.toFixed(1)}%`
                ) : (
                  <MissingValue />
                )}
              </dd>
            </div>
          </dl>

          {chartData.length > 0 ? (
            <GroupedBarChart
              data={chartData}
              seriesLabels={['Ingresos', 'Gastos']}
              seriesColors={['var(--color-status-good)', 'var(--color-status-critical)']}
              ariaLabel={`Comparativa de ingresos y gastos: ${chartData
                .map((d) => `${d.key} ingresos ${d.formattedValues[0]}, gastos ${d.formattedValues[1]}`)
                .join('; ')}`}
            />
          ) : null}
        </div>
      ) : null}
    </DashboardCard>
  );
}
