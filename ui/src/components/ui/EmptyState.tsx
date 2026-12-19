import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  /** One short line explaining why it is empty / what to do. */
  hint?: ReactNode;
  /** Primary action button/link rendered at the top of the message. */
  action?: ReactNode;
  /** `error` swaps the copy for a failure tone + optional retry. */
  variant?: 'empty' | 'error';
  onRetry?: () => void;
  className?: string;
}

/**
 * Shared empty/failure placeholder. Shows a clear title, an optional plain
 * hint explaining what happens next, and an optional retry or action.
 */
export function EmptyState({
  icon,
  title,
  hint,
  action,
  variant = 'empty',
  onRetry,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center',
        variant === 'error' ? 'border-status-critical/35 bg-status-critical/[0.06]' : 'border-hairline/60',
        className,
      )}
    >
      {icon ? (
        <div className={cn('mb-1', variant === 'error' ? 'text-status-critical' : 'text-ink-muted')}>{icon}</div>
      ) : null}
      {action ? <div className="mb-1">{action}</div> : null}
      <p className={cn('text-sm font-medium', variant === 'error' ? 'text-status-critical' : 'text-ink-secondary')}>
        {title}
      </p>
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
