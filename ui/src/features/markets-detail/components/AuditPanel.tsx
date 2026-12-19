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
import { actionLabel, formatPercent } from '../marketsCopy.ts';
import type { FeedbackSummaryResponse, PredictionAuditRow } from '../types.ts';
import { SmallMetric } from './MarketPrimitives.tsx';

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
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconShieldCheck aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Calidad del modelo</h2>
        </div>
        <span className="text-xs text-ink-muted">{formatCount(summary?.evaluated_predictions)}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !report || !summary?.evaluated_predictions ? (
        <EmptyState
          icon={<IconShieldCheck aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin feedback evaluado todavía"
          hint="Aparece cuando una predicción pasada ya tiene su etiqueta materializada."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
            <SmallMetric label="Acierto" value={formatPercent(summary.accuracy)} />
            <SmallMetric label="Confianza" value={formatPercent(summary.mean_confidence)} />
            <SmallMetric label="Retorno medio" value={formatPercent(summary.mean_outcome_return)} />
            <SmallMetric label="Retorno total" value={formatPercent(summary.total_outcome_return)} />
          </div>

          <DataTable
            ariaLabel="Calidad del modelo por acción"
            rows={actionRows}
            getRowKey={(row, i) => row.action ?? String(i)}
            columns={[
              { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{row.action ?? 'HOLD'}</span> },
              { key: 'casos', header: 'Casos', numeric: true, render: (row) => formatCount(row.count) },
              { key: 'acierto', header: 'Acierto', numeric: true, render: (row) => formatPercent(row.accuracy) },
              { key: 'conf', header: 'Confianza', numeric: true, priority: 'secondary', render: (row) => formatPercent(row.mean_confidence) },
              { key: 'retorno', header: 'Retorno', numeric: true, render: (row) => <span className={metricTone(row.total_outcome_return)}>{formatPercent(row.total_outcome_return)}</span> },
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
  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconHistory aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          <h2 className="text-sm font-medium text-ink">Auditoría</h2>
        </div>
        <span className="text-xs text-ink-muted">{rows.length}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconInbox aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin predicciones históricas"
          hint="Cada corrida de inferencia agrega una fila auditable."
        />
      ) : (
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
                <span className="whitespace-nowrap text-ink">
                  {row.model?.name ?? 'Modelo'}:{row.model?.version ?? <MissingValue />}
                </span>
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
      )}
    </section>
  );
}
