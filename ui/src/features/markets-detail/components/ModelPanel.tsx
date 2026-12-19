import { IconBrain } from '@tabler/icons-react';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { feedbackLabel } from '../format.ts';
import type { Analysis } from '../types.ts';
import { InfoRow } from './MarketPrimitives.tsx';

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

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center gap-2">
        <IconBrain aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
        <h2 className="text-sm font-medium text-ink">Modelo</h2>
      </div>
      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : (
        <div className="space-y-3 text-sm">
          <InfoRow label="Nombre" value={model?.name ?? <MissingValue />} />
          <InfoRow label="Versión" value={model?.version ?? <MissingValue />} />
          <InfoRow label="Feature set" value={model?.feature_set ?? <MissingValue />} />
          <InfoRow label="Label" value={model?.label_method ?? <MissingValue />} />
          <InfoRow label="Resultado" value={analysis ? feedbackLabel(feedback) : <MissingValue />} />
        </div>
      )}
    </section>
  );
}
