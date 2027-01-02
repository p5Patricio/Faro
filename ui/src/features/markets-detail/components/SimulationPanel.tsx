import { Suspense, lazy } from 'react';
import { IconActivity, IconDeviceFloppy } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { DataTable } from '../../../components/ui/DataTable.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { InfoLabel } from '../../../components/ui/Tooltip.tsx';
import { formatBarDay } from '../../../lib/barDay.ts';
import {
  formatBasisPoints,
  formatCount,
  formatCurrencyOrNA,
  formatShortDate,
  metricTone,
  paperPositionTone,
  signalTone,
} from '../format.ts';
import {
  METRIC_COPY,
  actionLabel,
  formatCostPercent,
  formatPercent,
  modelLabel,
  paperTradingNote,
  positionLabel,
} from '../marketsCopy.ts';
import type { PaperTradingResponse, PaperTradingRunRow } from '../types.ts';
import { ChartLoadingState, MetricLabel, SmallMetric } from './MarketPrimitives.tsx';

const EquityCurveChart = lazy(() =>
  import('../../../components/EquityCurveChart').then((module) => ({ default: module.EquityCurveChart })),
);

export function SimulationPanel({
  onPersist,
  paper,
  runs,
  runsError,
  riskError,
  onRetryRisk,
  saving,
  status,
  error,
  onRetry,
}: {
  onPersist: () => void;
  paper: PaperTradingResponse | null;
  runs: PaperTradingRunRow[];
  runsError?: string;
  riskError?: string | null;
  onRetryRisk: () => void;
  saving: boolean;
  status: string | null;
  error?: string;
  onRetry: () => void;
}) {
  const metrics = paper?.metrics;
  const note = paper ? paperTradingNote(metrics) : null;
  const recentSignals = (paper?.timeline ?? []).slice(-5).reverse();
  const recentTrades = (paper?.timeline ?? [])
    .filter((row) => Math.abs(row.exposure_delta ?? 0) > 0)
    .slice(-5)
    .reverse();

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconActivity aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          <h2 className="text-sm font-medium text-ink">Simulación con dinero ficticio</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-md px-2 py-1 text-xs ${paperPositionTone(metrics?.open_position)}`}>
            {positionLabel(metrics?.open_position)}
          </span>
          <WarmTooltip
            content="Guardar esta simulación para compararla después"
            side="bottom"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <button
              type="button"
              onClick={onPersist}
              disabled={!paper || saving}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-hairline/70 px-3 text-xs text-ink transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconDeviceFloppy aria-hidden="true" size={14} stroke={1.75} />
              {saving ? 'Guardando' : 'Guardar'}
            </button>
          </WarmTooltip>
        </div>
      </div>
      <p className="mb-4 text-xs text-ink-secondary">
        Qué habría pasado si hubieras seguido las señales del modelo, sin arriesgar dinero real.
      </p>
      {status ? <p className="mb-4 text-xs text-ink-secondary">{status}</p> : null}
      {riskError ? <MissingData reason={riskError} onRetry={onRetryRisk} className="mb-4 py-4" /> : null}

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !paper ? (
        <EmptyState
          icon={<IconActivity aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin simulación disponible"
          hint="Las predicciones se generan solas después de la descarga diaria."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <SmallMetric label={<MetricLabel term="accountValue" />} value={formatCurrencyOrNA(metrics?.final_equity ?? metrics?.initial_capital)} />
            <SmallMetric label={<MetricLabel term="result" />} value={formatPercent(metrics?.total_return)} />
            <SmallMetric label={<MetricLabel term="worstDrop" />} value={formatPercent(metrics?.max_drawdown)} />
            <SmallMetric label={<MetricLabel term="operations" />} value={formatCount(metrics?.trade_count)} />
            <SmallMetric label={<MetricLabel term="invested" />} value={formatPercent(metrics?.average_abs_exposure)} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start">
            <div className="rounded-lg border border-hairline/70 p-3">
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-medium text-ink">Evolución de la cuenta</h3>
                  <p className="text-xs text-ink-muted">
                    {formatCount(metrics?.signal_count)} señales del modelo, {formatCount(metrics?.active_signal_count)} de compra o venta
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                  <InfoLabel label={METRIC_COPY.costPerOperation.label} hint={METRIC_COPY.costPerOperation.hint} />
                  {metrics?.fee_bps == null || metrics?.slippage_bps == null ? (
                    <MissingValue />
                  ) : (
                    formatCostPercent(metrics.fee_bps + metrics.slippage_bps)
                  )}
                </span>
              </div>
              {note ? <p className="mb-3 rounded-md bg-inset px-3 py-2 text-xs text-ink-secondary">{note}</p> : null}
              <Suspense fallback={<ChartLoadingState height={260} />}>
                <EquityCurveChart data={paper.timeline} />
              </Suspense>
            </div>

            <PaperTradingRunsPanel rows={runs} error={runsError} onRetry={onRetry} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
            {recentTrades.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-ink">Operaciones recientes</h3>
                <DataTable
                  ariaLabel="Operaciones recientes de la simulación"
                  rows={recentTrades}
                  getRowKey={(row, i) => `trade-${row.timestamp ?? i}`}
                  columns={[
                    { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatBarDay(row.timestamp) : <MissingValue />) },
                    { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{actionLabel(row.action)}</span> },
                    { key: 'delta', header: 'Cambio de posición', numeric: true, priority: 'secondary', render: (row) => formatPercent(row.exposure_delta) },
                    { key: 'costo', header: 'Costo', numeric: true, render: (row) => formatBasisPoints(row.cost) },
                    { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, render: (row) => formatCurrencyOrNA(row.equity) },
                  ]}
                />
              </div>
            ) : null}

            {recentSignals.length === 0 ? (
              <div className={recentTrades.length === 0 ? 'xl:col-span-2' : undefined}>
                <EmptyState
                  icon={<IconActivity aria-hidden="true" size={24} stroke={1.75} />}
                  title="Todavía no hay señales para mostrar"
                />
              </div>
            ) : (
              <div className={recentTrades.length === 0 ? 'xl:col-span-2' : undefined}>
                <h3 className="mb-2 text-sm font-medium text-ink">Señales recientes</h3>
                <DataTable
                  ariaLabel="Señales recientes de la simulación"
                  rows={recentSignals}
                  getRowKey={(row, i) => `signal-${row.timestamp ?? i}`}
                  columns={[
                    { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatBarDay(row.timestamp) : <MissingValue />) },
                    { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{actionLabel(row.action)}</span> },
                    { key: 'precio', header: 'Precio', numeric: true, priority: 'secondary', render: (row) => formatCurrencyOrNA(row.price) },
                    { key: 'posicion', header: 'Posición', render: (row) => positionLabel(row.position_state) },
                    { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, render: (row) => formatCurrencyOrNA(row.equity) },
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function PaperTradingRunsPanel({
  rows,
  error,
  onRetry,
}: {
  rows: PaperTradingRunRow[];
  error?: string;
  onRetry: () => void;
}) {
  const best = [...rows].sort((a, b) => (b.metrics?.total_return ?? -Infinity) - (a.metrics?.total_return ?? -Infinity))[0];
  const technicalIds = [
    ...new Set(
      rows
        .map((row) => [row.model?.name ?? row.params?.model_name, row.model?.version ?? row.params?.model_version ?? row.name].filter(Boolean).join(':'))
        .filter(Boolean),
    ),
  ];

  return (
    <div className="rounded-lg border border-hairline/70 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-ink">Simulaciones guardadas</h3>
          {error ? null : (
            <p className="text-xs text-ink-muted">
              {rows.length > 0 && best ? `Mejor resultado: ${formatPercent(best.metrics?.total_return)}` : 'Todavía no guardas ninguna'}
            </p>
          )}
        </div>
        {error ? null : <span className="text-xs text-ink-muted">{rows.length}</span>}
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconDeviceFloppy aria-hidden="true" size={24} stroke={1.75} />}
          title="Aún no hay simulaciones guardadas"
          hint="Pulsa «Guardar» para conservar esta y compararla después."
        />
      ) : (
        <div className="space-y-3">
          <DataTable
            ariaLabel="Simulaciones guardadas"
            rows={rows}
            getRowKey={(row, i) => row.id ?? row.name ?? String(i)}
            columns={[
              {
                key: 'modelo',
                header: 'Modelo',
                render: (row) => (
                  <span className="whitespace-nowrap text-ink">
                    {modelLabel(row.model?.name ?? row.params?.model_name)}
                  </span>
                ),
              },
              { key: 'retorno', header: METRIC_COPY.result.label, numeric: true, render: (row) => <span className={metricTone(row.metrics?.total_return)}>{formatPercent(row.metrics?.total_return)}</span> },
              { key: 'dd', header: METRIC_COPY.worstDrop.label, numeric: true, render: (row) => formatPercent(row.metrics?.max_drawdown) },
              { key: 'trades', header: METRIC_COPY.operations.label, numeric: true, render: (row) => formatCount(row.metrics?.trade_count) },
              { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, priority: 'secondary', render: (row) => formatCurrencyOrNA(row.metrics?.final_equity) },
              { key: 'fecha', header: 'Fecha', numeric: true, priority: 'secondary', render: (row) => (row.created_at ? formatShortDate(row.created_at) : <MissingValue />) },
            ]}
          />

          {technicalIds.length > 0 ? (
            <details className="rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-xs text-ink-secondary">
              <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
                Detalles técnicos
              </summary>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-ink">
                {technicalIds.map((id) => (
                  <li key={id} className="truncate">{id}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
    </div>
  );
}
