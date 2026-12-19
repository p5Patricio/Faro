import { IconHistory, IconInbox, IconShieldCheck } from '@tabler/icons-react';
import { DataTable } from '../../../components/ui/DataTable.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import {
  feedbackLabel,
  formatCount,
  formatShortDate,
  humanizeReason,
  metricTone,
  signalTone,
} from '../format.ts';
import { actionLabel, formatPercent, modelLabel } from '../marketsCopy.ts';
import type { FeedbackSummaryResponse, PredictionAuditRow } from '../types.ts';
import { MetricLabel, SmallMetric } from './MarketPrimitives.tsx';

export function AuditPanel({
  historyRows,
  historyError,
  feedbackReport,
  feedbackError,
  onRetry,
}: {
  historyRows: PredictionAuditRow[];
  historyError?: string;
  feedbackReport: FeedbackSummaryResponse | null;
  feedbackError?: string;
  onRetry: () => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
      <PredictionHistoryPanel rows={historyRows} error={historyError} onRetry={onRetry} />
      <FeedbackQualityPanel report={feedbackReport} error={feedbackError} onRetry={onRetry} />
    </div>
  );
}

function FeedbackQualityPanel({
  report,
  error,
  onRetry,
}: {
  report: FeedbackSummaryResponse | null;
  error?: string;
  onRetry: () => void;
}) {
  const summary = report?.summary;
  const actionRows = report?.by_action ?? [];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IconShieldCheck aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
            <h2 className="text-sm font-medium text-ink">Calidad del modelo</h2>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            Qué tan acertadas fueron las predicciones pasadas que ya se pueden comprobar.
          </p>
        </div>
        <span className="shrink-0 text-xs text-ink-muted">{formatCount(summary?.evaluated_predictions)}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !report || !summary?.evaluated_predictions ? (
        <EmptyState
          icon={<IconShieldCheck aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin resultados comprobados todavía"
          hint="Aparecen cuando pasa el plazo de cada predicción y se compara con el precio real."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
            <SmallMetric label={<MetricLabel term="accuracy" />} value={formatPercent(summary.accuracy)} />
            <SmallMetric label={<MetricLabel term="meanConfidence" />} value={formatPercent(summary.mean_confidence)} />
            <SmallMetric label={<MetricLabel term="meanReturn" />} value={formatPercent(summary.mean_outcome_return)} />
            <SmallMetric label={<MetricLabel term="totalReturn" />} value={formatPercent(summary.total_outcome_return)} />
          </div>

          <DataTable
            ariaLabel="Calidad del modelo por acción"
            rows={actionRows}
            getRowKey={(row, i) => row.action ?? String(i)}
            columns={[
              {
                key: 'accion',
                header: 'Acción',
                render: (row) => (
                  <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>
                    {actionLabel(row.action ?? 'HOLD')}
                  </span>
                ),
              },
              { key: 'casos', header: 'Casos', numeric: true, render: (row) => formatCount(row.count) },
              { key: 'acierto', header: 'Acierto', numeric: true, render: (row) => formatPercent(row.accuracy) },
              { key: 'conf', header: 'Confianza', numeric: true, priority: 'secondary', render: (row) => formatPercent(row.mean_confidence) },
              { key: 'retorno', header: 'Rendimiento', numeric: true, render: (row) => <span className={metricTone(row.total_outcome_return)}>{formatPercent(row.total_outcome_return)}</span> },
            ]}
          />
        </div>
      )}
    </section>
  );
}

function PredictionHistoryPanel({
  rows,
  error,
  onRetry,
}: {
  rows: PredictionAuditRow[];
  error?: string;
  onRetry: () => void;
}) {
  const technicalIds = [
    ...new Set(
      rows
        .map((row) => [row.model?.name, row.model?.version].filter(Boolean).join(':'))
        .filter(Boolean),
    ),
  ];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IconHistory aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
            <h2 className="text-sm font-medium text-ink">Auditoría</h2>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            Registro de señales anteriores emitidas para este activo.
          </p>
        </div>
        <span className="shrink-0 text-xs text-ink-muted">{rows.length}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconInbox aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin señales anteriores"
          hint="Cada análisis diario agrega una fila para revisar el historial."
        />
      ) : (
        <div className="space-y-3">
          <DataTable
            ariaLabel="Historial de predicciones"
            rows={rows}
            getRowKey={(row, i) => String(row.prediction_id ?? row.timestamp ?? i)}
            columns={[
              { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatShortDate(row.timestamp) : <MissingValue />) },
              { key: 'accion', header: 'Acción', priority: 'secondary', render: (row) => <span className={`font-medium ${signalTone(row.action).text}`}>{actionLabel(row.action)}</span> },
              {
                key: 'modelo',
                header: 'Modelo',
                render: (row) => (
                  <span className="whitespace-nowrap text-ink">{modelLabel(row.model?.name)}</span>
                ),
              },
              { key: 'conf', header: 'Confianza', numeric: true, render: (row) => formatPercent(row.confidence) },
              { key: 'resultado', header: 'Resultado', priority: 'secondary', render: (row) => feedbackLabel(row.feedback) },
              {
                key: 'riesgo',
                header: 'Riesgo',
                priority: 'secondary',
                render: (row) => {
                  const blocked = row.risk?.blocked_reasons ?? [];
                  return blocked.length > 0
                    ? blocked.map(humanizeReason).join(', ')
                    : formatPercent(row.risk?.position_size);
                },
              },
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
    </section>
  );
}
