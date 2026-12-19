import type { ReactNode } from 'react';
import { IconCircleMinus, IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { InfoLabel } from '../../../components/ui/Tooltip.tsx';
import { METRIC_COPY } from '../marketsCopy.ts';
import type { Signal } from '../types.ts';

export function MetricInline({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-ink-secondary">{label}</p>
      <p className="text-lg font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

export function MetricBox({ icon, label, value }: { icon?: ReactNode; label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-3">
      {icon ? <div className="mb-2 text-ink-secondary">{icon}</div> : null}
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="text-lg font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

export function SmallMetric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-3">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 text-sm font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

/** A metric name with its "?" explanation, from the shared copy so every tab says the same thing. */
export function MetricLabel({ term }: { term: keyof typeof METRIC_COPY }) {
  return <InfoLabel label={METRIC_COPY[term].label} hint={METRIC_COPY[term].hint} />;
}

export function InfoRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-hairline/45 pb-2 last:border-b-0 last:pb-0">
      <span className="text-ink-muted">{label}</span>
      <span className="truncate text-right text-ink">{value}</span>
    </div>
  );
}

export function ChartLoadingState({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-lg border border-dashed border-hairline/70 text-sm text-ink-muted"
      style={{ height }}
    >
      Cargando gráfico
    </div>
  );
}

export function SignalIcon({ signal, className }: { signal: Signal; className: string }) {
  if (signal === 'BUY') return <IconTrendingUp aria-hidden="true" size={24} stroke={1.75} className={className} />;
  if (signal === 'SELL') return <IconTrendingDown aria-hidden="true" size={24} stroke={1.75} className={className} />;
  return <IconCircleMinus aria-hidden="true" size={24} stroke={1.75} className={className} />;
}
