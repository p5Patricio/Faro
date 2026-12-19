import { IconUsers } from '@tabler/icons-react';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import {
  formatCount,
  formatCurrencyOrNA,
  recommendationLabel,
  recommendationTone,
} from '../format.ts';
import type { AnalystConsensusResponse } from '../types.ts';
import { MetricLabel, SmallMetric } from './MarketPrimitives.tsx';

export function AnalystConsensusPanel({
  consensus,
  error,
  onRetry,
}: {
  consensus: AnalystConsensusResponse | null;
  error?: string;
  onRetry: () => void;
}) {
  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <IconUsers aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
            <h2 className="text-sm font-medium text-ink">Consenso de analistas</h2>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            Referencia pública de analistas externos; no es asesoría de inversión.
          </p>
        </div>
        {consensus ? (
          <span className={`shrink-0 rounded-md px-2 py-1 text-xs ${recommendationTone(consensus.recommendation_key)}`}>
            {recommendationLabel(consensus.recommendation_key)}
          </span>
        ) : null}
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !consensus ? (
        <EmptyState
          icon={<IconUsers aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin consenso de analistas"
          hint="Todavía no hay una lectura de Wall Street guardada para este activo."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <SmallMetric label={<MetricLabel term="analystCount" />} value={formatCount(consensus.analyst_count)} />
            <SmallMetric label={<MetricLabel term="analystTargetMean" />} value={formatCurrencyOrNA(consensus.target_mean)} />
            <SmallMetric
              label={<MetricLabel term="analystTargetRange" />}
              value={`${formatCurrencyOrNA(consensus.target_low)} - ${formatCurrencyOrNA(consensus.target_high)}`}
            />
          </div>

          <div className="grid grid-cols-5 gap-2 text-center">
            <RatingBucket label="Compra fuerte" value={consensus.strong_buy} tone="text-status-good" />
            <RatingBucket label="Compra" value={consensus.buy} tone="text-status-good" />
            <RatingBucket label="Mantener" value={consensus.hold} tone="text-ink-secondary" />
            <RatingBucket label="Venta" value={consensus.sell} tone="text-status-critical" />
            <RatingBucket label="Venta fuerte" value={consensus.strong_sell} tone="text-status-critical" />
          </div>
        </div>
      )}
    </section>
  );
}

function RatingBucket({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-2">
      <p className={`text-sm font-semibold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[10px] leading-tight text-ink-muted">{label}</p>
    </div>
  );
}
