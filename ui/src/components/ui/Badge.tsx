import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

type BadgeTone = 'neutral' | 'ok' | 'warning' | 'critical' | 'info' | 'beam';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-ink-secondary',
  ok: 'bg-status-good/10 text-status-good',
  warning: 'bg-status-warning/10 text-status-warning',
  critical: 'bg-status-critical/10 text-status-critical',
  info: 'bg-cobalt/15 text-cobalt',
  beam: 'bg-beam/15 text-beam',
};

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}

/** Small uppercase status pill. Minimum readable size is 12px (`text-xs`). */
export function Badge({ children, tone = 'neutral', className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium uppercase tracking-wide',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
