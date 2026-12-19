import { actionLabel } from '../../lib/actionLabel.ts';
import { cn } from '../../lib/cn.ts';
import { MissingValue } from './MissingData.tsx';

const ORDER = ['BUY', 'HOLD', 'SELL'] as const;
const SEGMENT_TONE: Record<string, string> = {
  BUY: 'bg-status-good',
  HOLD: 'bg-ink-muted',
  SELL: 'bg-status-critical',
};

interface ProbabilityBarProps {
  probabilities?: Record<string, number | null | undefined> | null;
  className?: string;
}

/** A single stacked bar of the action distribution, replacing three bars. */
export function ProbabilityBar({ probabilities, className }: ProbabilityBarProps) {
  if (!probabilities) {
    return <MissingValue reason="Sin distribución de probabilidades" className={className} />;
  }

  const total = ORDER.reduce((sum, key) => {
    const value = probabilities[key];
    return typeof value === 'number' && Number.isFinite(value) ? sum + value : sum;
  }, 0);

  if (total <= 0) {
    return <MissingValue reason="Sin distribución de probabilidades" className={className} />;
  }

  const parts = ORDER.map((key) => {
    const value = probabilities[key];
    return {
      key,
      pct: typeof value === 'number' && Number.isFinite(value) ? (value / total) * 100 : null,
    };
  });

  return (
    <div className={className}>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-hairline/40"
        role="img"
        aria-label={parts
          .map((p) => `${actionLabel(p.key)} ${p.pct !== null ? `${p.pct.toFixed(0)}%` : 'Falta información'}`)
          .join(', ')}
      >
        {parts.map((part) =>
          part.pct !== null && part.pct > 0 ? (
            <div
              key={part.key}
              className={cn('h-full transition-[width]', SEGMENT_TONE[part.key])}
              style={{ width: `${part.pct}%` }}
            />
          ) : null,
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map((part) => (
          <span key={part.key} className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
            <span className={cn('h-2 w-2 rounded-full', SEGMENT_TONE[part.key])} />
            {actionLabel(part.key)}
            {part.pct !== null ? (
              <span className="font-medium tabular-nums text-ink">{part.pct.toFixed(0)}%</span>
            ) : (
              <MissingValue />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
