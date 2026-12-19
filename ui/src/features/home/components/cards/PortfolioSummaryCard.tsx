import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { IconBriefcase, IconInfoCircle } from '@tabler/icons-react';
import { DonutChart } from '../../../../components/charts/DonutChart.tsx';
import { BASE_CURRENCY, formatCents } from '../../../finance/lib/format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { HomePositionsResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

const PORTFOLIO_SLICE_COLORS = [
  'var(--color-cat-vivienda)',
  'var(--color-cat-transporte)',
  'var(--color-beam)',
  'var(--color-cat-personales)',
  'var(--color-cat-alimentacion)',
];

export function PortfolioSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomePositionsResponse>;
  className?: string;
} = {}) {
  const navigate = useNavigate();
  const internal = useHomeResource<HomePositionsResponse>(
    '/investments/positions',
    'No se pudo cargar tu portafolio de inversiones.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const positions = useMemo(() => data?.positions ?? [], [data?.positions]);
  const insufficient = !loading && !error && (!data || data.data_sufficient === false || positions.length === 0);
  const emptyReason = insufficient
    ? (data?.reason ?? 'Aún no tienes posiciones abiertas registradas en tu libro de inversiones.')
    : null;

  const { totalCostCents, topFive } = useMemo(() => {
    const bySymbol = new Map<string, number>();
    let total = 0;
    for (const position of positions) {
      total += position.cost_basis_mxn_cents;
      bySymbol.set(position.symbol, (bySymbol.get(position.symbol) ?? 0) + position.cost_basis_mxn_cents);
    }
    const sorted = [...bySymbol.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([symbol, cents]) => ({
        name: symbol,
        value: cents,
        formattedValue: formatCents(cents, BASE_CURRENCY),
      }));
    return { totalCostCents: total, topFive: sorted };
  }, [positions]);

  return (
    <DashboardCard
      title="Mi portafolio"
      icon={<IconBriefcase aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Conteo de posiciones y costo base acumulado en MXN de tus inversiones."
      to="/inversiones"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      emptyAction={
        <button
          type="button"
          onClick={() => navigate('/inversiones')}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-xs font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50"
        >
          + Registrar operación
        </button>
      }
      className={className}
    >
      <div className="space-y-3">
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
            <dt className="text-[11px] text-ink-muted">Posiciones</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{positions.length}</dd>
          </div>
          <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
            <dt className="text-[11px] text-ink-muted">Costo base (MXN)</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
              {formatCents(totalCostCents, BASE_CURRENCY)}
            </dd>
          </div>
        </dl>

        {topFive.length > 0 ? (
          <div className="flex flex-col items-center gap-3 @[360px]:flex-row">
            <DonutChart
              data={topFive}
              colors={PORTFOLIO_SLICE_COLORS}
              centerLabel="Top 5"
              centerValue={`${positions.length} pos.`}
              ariaLabel={`Distribución del top 5 por costo base: ${topFive
                .map((item) => `${item.name} ${item.formattedValue}`)
                .join(', ')}`}
            />
            <ul className="w-full min-w-0 flex-1 space-y-1.5 text-xs">
              {topFive.map((item, index) => {
                const sharePct = totalCostCents > 0 ? Math.round((item.value / totalCostCents) * 100) : 0;
                return (
                  <li key={item.name} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: PORTFOLIO_SLICE_COLORS[index % PORTFOLIO_SLICE_COLORS.length] }}
                      />
                      <span className="truncate font-medium text-ink">{item.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-secondary">
                      {sharePct}% · {item.formattedValue}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <p className="flex items-start gap-1.5 text-[11px] text-ink-muted">
          <IconInfoCircle aria-hidden="true" size={14} stroke={1.75} className="mt-0.5 shrink-0" />
          <span>Valor de mercado aún no disponible; se muestra el costo base en MXN.</span>
        </p>
      </div>
    </DashboardCard>
  );
}
