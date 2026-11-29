import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { IconAlertTriangle, IconArrowUpRight, IconInfoCircle, IconRefresh } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { cn } from '../../../lib/cn.ts';

export interface DashboardCardProps {
  title: string;
  icon: ReactNode;
  tooltip: string;
  to: string;
  linkLabel?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyReason?: string | null;
  headerBadge?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/**
 * Theme-safe summary card for the Home dashboard.
 * Uses only CSS theme tokens so every state stays readable in light and dark modes.
 */
export function DashboardCard({
  title,
  icon,
  tooltip,
  to,
  linkLabel = 'Ver detalle',
  loading = false,
  error = null,
  onRetry,
  emptyReason = null,
  headerBadge,
  footer,
  className,
  children,
}: DashboardCardProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        '@container flex flex-col rounded-xl border border-hairline/70 bg-surface/90 p-4 backdrop-blur-sm md:p-5',
        className,
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <WarmTooltip
            content={tooltip}
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label={`${title}: ${tooltip}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              {icon}
            </span>
          </WarmTooltip>
          <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
          {headerBadge}
        </div>

        <WarmTooltip
          content={`Ir a ${title.toLowerCase()}`}
          side="top"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <Link
            to={to}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-cobalt transition hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
          >
            <span>{linkLabel}</span>
            <IconArrowUpRight aria-hidden="true" size={14} stroke={1.75} />
          </Link>
        </WarmTooltip>
      </header>

      <div className="flex-1">
        {error ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-lg border border-status-critical/40 bg-status-critical/10 p-3 text-xs text-ink"
          >
            <div className="flex items-start gap-2">
              <IconAlertTriangle
                aria-hidden="true"
                size={16}
                stroke={1.75}
                className="mt-0.5 shrink-0 text-status-critical"
              />
              <span>{error}</span>
            </div>
            {onRetry ? (
              <WarmTooltip
                content="Volver a cargar esta tarjeta"
                side="top"
                surfaceColor="var(--color-ink)"
                inkColor="var(--color-canvas)"
              >
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:border-cobalt/60 hover:text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                >
                  <IconRefresh aria-hidden="true" size={13} stroke={1.75} />
                  <span>Reintentar</span>
                </button>
              </WarmTooltip>
            ) : null}
          </div>
        ) : loading ? (
          <div aria-busy="true" className="space-y-2.5 py-2">
            <div className="h-4 w-1/2 animate-pulse rounded bg-surface-2" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-surface-2" />
            <div className="h-16 w-full animate-pulse rounded-lg bg-inset" />
          </div>
        ) : emptyReason ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-dashed border-hairline/80 bg-inset/60 p-3.5 text-xs text-ink-secondary">
            <IconInfoCircle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0 text-ink-muted" />
            <p className="leading-relaxed">{emptyReason}</p>
          </div>
        ) : (
          children
        )}
      </div>

      {footer ? <footer className="mt-3 border-t border-hairline/50 pt-2.5">{footer}</footer> : null}
    </section>
  );
}
