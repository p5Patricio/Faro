import { IconBrain } from '@tabler/icons-react';
import { DataBadge } from '../../../components/ui/DataBadge.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { feedbackLabel } from '../format.ts';
import { featureSetLabel, labelMethodLabel, modelLabel } from '../marketsCopy.ts';
import type { Analysis } from '../types.ts';
import { InfoRow, MetricLabel } from './MarketPrimitives.tsx';

export function ModelPanel({
  analysis,
  error,
  onRetry,
}: {
  analysis: Analysis | null;
  error?: string;
  onRetry?: () => void;
}) {
  const model = analysis?.model;
  const feedback = analysis?.feedback;
  const hasTechnicalDetails = Boolean(
    model?.name || model?.version || model?.feature_set || model?.label_method || model?.run_id,
  );

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3">
        <div className="flex items-center gap-2">
          <IconBrain aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Modelo</h2>
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
          Resumen informativo del modelo que generó la señal.
        </p>
      </div>
      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : (
        <div className="space-y-4">
          <div className="space-y-3 text-sm">
            <InfoRow label={<MetricLabel term="modelType" />} value={model?.name ? modelLabel(model.name) : <MissingValue />} />
            <InfoRow label={<MetricLabel term="dataUsed" />} value={model?.feature_set ? featureSetLabel(model.feature_set) : <MissingValue />} />
            <InfoRow label={<MetricLabel term="targetMethod" />} value={model?.label_method ? labelMethodLabel(model.label_method) : <MissingValue />} />
            <InfoRow label={<MetricLabel term="lastEvaluation" />} value={analysis ? feedbackLabel(feedback) : <MissingValue />} />
            <InfoRow
              label={<MetricLabel term="modelAge" />}
              value={
                <DataBadge
                  source="Modelo"
                  timestamp={model?.trained_at ?? model?.created_at ?? null}
                  staleAfterHours={30 * 24}
                />
              }
            />
          </div>

          {hasTechnicalDetails ? (
            <details className="rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-xs text-ink-secondary">
              <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
                Detalles técnicos
              </summary>
              <dl className="mt-2 space-y-1.5 font-mono text-[11px]">
                {model?.name ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">model_name</dt>
                    <dd className="truncate text-ink">{model.name}</dd>
                  </div>
                ) : null}
                {model?.version ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">version</dt>
                    <dd className="truncate text-ink">{model.version}</dd>
                  </div>
                ) : null}
                {model?.feature_set ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">feature_set</dt>
                    <dd className="truncate text-ink">{model.feature_set}</dd>
                  </div>
                ) : null}
                {model?.label_method ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">label_method</dt>
                    <dd className="truncate text-ink">{model.label_method}</dd>
                  </div>
                ) : null}
                {model?.run_id ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">run_id</dt>
                    <dd className="truncate text-ink">{model.run_id}</dd>
                  </div>
                ) : null}
              </dl>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}
