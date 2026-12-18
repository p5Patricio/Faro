import { actionLabel } from '../../lib/actionLabel.ts';
import { cn } from '../../lib/cn.ts';

type Signal = 'BUY' | 'SELL' | 'HOLD' | string;

const DOT_TONE: Record<string, string> = {
  BUY: 'bg-status-good',
  SELL: 'bg-status-critical',
  HOLD: 'bg-ink-muted',
};

interface SignalSparklineProps {
  /** Oldest → newest. Only the last `max` are shown. */
  signals: Signal[];
  max?: number;
  className?: string;
}

/**
 * Categorical sparkline for signal history: one dot per recent decision,
 * oldest left, newest emphasised. Shows regime / stability at a glance.
 */
export function SignalSparkline({ signals, max = 12, className }: SignalSparklineProps) {
  if (signals.length === 0) return null;
  const shown = signals.slice(-max);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="text-xs uppercase tracking-wide text-ink-muted">Últimas decisiones</span>
      <div
        className="flex items-center gap-1"
        role="img"
        aria-label={`Últimas decisiones, de la más antigua a la más reciente: ${shown.map(actionLabel).join(', ')}`}
      >
        {shown.map((signal, i) => {
          const newest = i === shown.length - 1;
          return (
            <span
              key={i}
              title={actionLabel(signal)}
              className={cn(
                'inline-block rounded-full',
                DOT_TONE[signal] ?? 'bg-ink-muted',
                newest ? 'h-2.5 w-2.5 ring-2 ring-ink/25' : 'h-2 w-2',
              )}
            />
          );
        })}
      </div>
    </div>
  );
}
