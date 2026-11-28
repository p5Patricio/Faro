import { useState, type ReactNode } from 'react';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import WarmTooltip from '../reactbits/WarmTooltip.tsx';
import { cn } from '../../lib/cn.ts';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  /** One short line explaining why it is empty / what to do. */
  hint?: ReactNode;
  /** A shell command the operator can run to populate this panel. */
  command?: string;
  /** Any extra action (a button/link). Rendered under the hint. */
  action?: ReactNode;
  /** `error` swaps the copy for a failure tone + optional retry. */
  variant?: 'empty' | 'error';
  onRetry?: () => void;
  className?: string;
}

/**
 * The single empty/failure placeholder. Teaches instead of just saying
 * "Sin datos": shows the next concrete step, and for an operator tool that
 * usually means a command to run.
 */
export function EmptyState({
  icon,
  title,
  hint,
  command,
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
      <p className={cn('text-sm font-medium', variant === 'error' ? 'text-status-critical' : 'text-ink-secondary')}>
        {title}
      </p>
      {hint ? <p className="max-w-sm text-xs text-ink-muted">{hint}</p> : null}
      {command ? <CommandChip command={command} /> : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 rounded-md border border-hairline/70 px-3 py-1 text-xs text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-cobalt/50"
        >
          Reintentar
        </button>
      ) : null}
      {action}
    </div>
  );
}

function CommandChip({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <WarmTooltip
      content={copied ? '¡Copiado!' : 'Copiar comando al portapapeles'}
      side="top"
      surfaceColor="var(--color-ink)"
      inkColor="var(--color-canvas)"
      className="mt-1 max-w-full"
    >
      <button
        type="button"
        onClick={copy}
        className="inline-flex max-w-full items-center gap-2 rounded-md border border-hairline/70 bg-inset px-2.5 py-1.5 text-left font-mono text-xs text-ink-secondary transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-cobalt/50"
      >
        <span className="truncate">{command}</span>
        {copied ? (
          <IconCheck aria-hidden="true" size={14} stroke={1.75} className="shrink-0 text-status-good" />
        ) : (
          <IconCopy aria-hidden="true" size={14} stroke={1.75} className="shrink-0 text-ink-muted" />
        )}
        <span className="sr-only">{copied ? 'Copiado' : 'Copiar comando'}</span>
      </button>
    </WarmTooltip>
  );
}
