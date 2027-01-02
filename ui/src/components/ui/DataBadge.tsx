import { useEffect, useState } from 'react';
import { IconAlertTriangle, IconClockHour3 } from '@tabler/icons-react';
import { formatBarDay } from '../../lib/barDay.ts';
import { cn } from '../../lib/cn.ts';
import { MissingValue } from './MissingData.tsx';

export interface DataBadgeProps {
  /** Human-readable origin label shown before the freshness timestamp (e.g. "Precios", "Modelo"). */
  source: string;
  /** ISO-8601 timestamp representing when the data was last updated or trained. */
  timestamp: string | null | undefined;
  /** Marks the badge as "Desactualizado" when older than this threshold in hours. */
  staleAfterHours?: number;
  /** Count only Monday-Friday (UTC) hours toward staleness, for markets closed on weekends. */
  skipWeekends?: boolean;
  /** `timestamp` is a daily bar: the title shows its trading day, without a time. */
  dailyBar?: boolean;
  /** Optional reference clock in milliseconds for deterministic formatting and tests. */
  nowMs?: number;
  className?: string;
}

const ABSOLUTE_ES_MX = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const RELATIVE_ES_MX = new Intl.RelativeTimeFormat('es-MX', {
  numeric: 'always',
});

function formatUpdatedRelativeEsMx(targetMs: number, refMs: number): string {
  const diffSeconds = Math.floor((refMs - targetMs) / 1000);
  if (diffSeconds < 60) {
    return 'Actualizado hace instantes';
  }
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) {
    return `Actualizado ${RELATIVE_ES_MX.format(-minutes, 'minute')}`;
  }
  const hours = Math.round(diffSeconds / 3600);
  if (hours < 24) {
    return `Actualizado ${RELATIVE_ES_MX.format(-hours, 'hour')}`;
  }
  const days = Math.round(diffSeconds / 86400);
  return `Actualizado ${RELATIVE_ES_MX.format(-days, 'day')}`;
}

const DAY_MS = 86_400_000;

/** Milliseconds between two instants that fall on Monday-Friday (UTC). */
function weekdayElapsedMs(fromMs: number, toMs: number): number {
  let elapsed = 0;
  let cursor = fromMs;
  while (cursor < toMs) {
    const segmentEnd = Math.min(Math.floor(cursor / DAY_MS) * DAY_MS + DAY_MS, toMs);
    const weekday = new Date(cursor).getUTCDay();
    if (weekday !== 0 && weekday !== 6) elapsed += segmentEnd - cursor;
    cursor = segmentEnd;
  }
  return elapsed;
}

/**
 * Displays data provenance and relative freshness in es-MX, with the absolute
 * timestamp in the `title` attribute and a "Desactualizado" mark past
 * `staleAfterHours`. Falls back to `MissingValue` when the timestamp is absent.
 */
export function DataBadge({
  source,
  timestamp,
  staleAfterHours,
  skipWeekends = false,
  dailyBar = false,
  nowMs,
  className,
}: DataBadgeProps) {
  const [clockMs, setClockMs] = useState(() => Date.now());

  useEffect(() => {
    if (nowMs !== undefined) return;
    const timerId = window.setInterval(() => setClockMs(Date.now()), 60_000);
    return () => window.clearInterval(timerId);
  }, [nowMs]);

  const targetMs = timestamp ? Date.parse(timestamp) : Number.NaN;
  const hasValidTimestamp = Boolean(timestamp) && !Number.isNaN(targetMs);

  if (!hasValidTimestamp) {
    return (
      <span
        className={cn(
          'inline-flex flex-wrap items-center gap-1.5 rounded-md border border-hairline/60 bg-surface-2 px-2 py-0.5 text-xs text-ink-secondary',
          className,
        )}
      >
        <span className="font-medium text-ink">{source}</span>
        <span aria-hidden="true" className="text-ink-muted">
          ·
        </span>
        <MissingValue reason={`Sin fecha de actualización para ${source}`} />
      </span>
    );
  }

  const refMs = nowMs ?? clockMs;
  const absoluteDate = dailyBar ? formatBarDay(timestamp!, { year: true }) : ABSOLUTE_ES_MX.format(new Date(targetMs));
  const relativeText = formatUpdatedRelativeEsMx(targetMs, refMs);
  const isStale =
    typeof staleAfterHours === 'number' &&
    staleAfterHours >= 0 &&
    (skipWeekends ? weekdayElapsedMs(targetMs, refMs) : refMs - targetMs) > staleAfterHours * 3_600_000;

  return (
    <span
      title={absoluteDate}
      className={cn(
        'inline-flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs',
        isStale
          ? 'border-status-warning/40 bg-status-warning/10 text-ink'
          : 'border-hairline/60 bg-surface-2 text-ink-secondary',
        className,
      )}
    >
      {isStale ? (
        <IconAlertTriangle aria-hidden="true" size={13} stroke={1.75} className="shrink-0 text-status-warning" />
      ) : (
        <IconClockHour3 aria-hidden="true" size={13} stroke={1.75} className="shrink-0 text-ink-muted" />
      )}
      <span className="font-medium text-ink">{source}</span>
      <span aria-hidden="true" className="text-ink-muted">
        ·
      </span>
      <time dateTime={timestamp ?? undefined}>{relativeText}</time>
      {isStale ? (
        <span className="rounded bg-status-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-status-warning">
          Desactualizado
        </span>
      ) : null}
    </span>
  );
}
