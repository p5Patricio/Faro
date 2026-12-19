import type { ReactNode } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { cn } from '../../lib/cn.ts';

export interface MissingDataProps {
  /** Short explanation of why the data is missing (e.g. backend 503 detail). */
  reason?: ReactNode;
  /** Guidance on what happens next or when the data updates. */
  hint?: ReactNode;
  /** Primary action button/link rendered at the top of the message. */
  action?: ReactNode;
  /** Renders a retry button when the underlying request can be repeated. */
  onRetry?: () => void;
  className?: string;
}

/**
 * Block placeholder shown when real data is unavailable. Always uses the fixed
 * heading "Falta información aquí" rather than inventing or preloading values.
 */
export function MissingData({ reason, hint, action, onRetry, className }: MissingDataProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed border-hairline/60 px-4 py-8 text-center',
        className,
      )}
    >
      <div className="mb-1 text-ink-muted">
        <IconInfoCircle aria-hidden="true" size={24} stroke={1.75} />
      </div>
      {action ? <div className="mb-1">{action}</div> : null}
      <p className="text-sm font-medium text-ink-secondary">Falta información aquí</p>
      {reason ? <p className="max-w-sm text-xs text-ink-secondary">{reason}</p> : null}
      {hint ? <p className="max-w-sm text-xs text-ink-muted">{hint}</p> : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-md border border-hairline/70 px-3 py-1 text-xs text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-cobalt/50"
        >
          Reintentar
        </button>
      ) : null}
    </div>
  );
}

export interface MissingValueProps {
  /** Optional explanation surfaced via title and aria-label. */
  reason?: string;
  className?: string;
}

/** Inline placeholder for metrics and table cells when a value is missing. */
export function MissingValue({ reason, className }: MissingValueProps) {
  return (
    <span
      className={cn('font-normal text-ink-muted', className)}
      title={reason}
      aria-label={reason ? `Falta información: ${reason}` : undefined}
    >
      Falta información
    </span>
  );
}
