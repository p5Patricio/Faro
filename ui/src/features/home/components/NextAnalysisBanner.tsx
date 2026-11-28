import { useEffect, useMemo, useState } from 'react';
import { IconAlertTriangle, IconClock, IconRefresh } from '@tabler/icons-react';
import Counter from '../../../components/reactbits/Counter.tsx';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { formatRelativeTimeEs, splitCountdown } from '../format.ts';
import { useHomeResource } from '../hooks/useHomeResource.ts';
import type { ScheduledJob, SystemJobsResponse } from '../types.ts';

function pickSoonestJob(jobs: ScheduledJob[]): { soonest: ScheduledJob | null; others: ScheduledJob[] } {
  if (jobs.length === 0) return { soonest: null, others: [] };
  const sorted = [...jobs].sort((a, b) => {
    const ta = Date.parse(a.next_run_at);
    const tb = Date.parse(b.next_run_at);
    const safeA = Number.isNaN(ta) ? Number.POSITIVE_INFINITY : ta;
    const safeB = Number.isNaN(tb) ? Number.POSITIVE_INFINITY : tb;
    return safeA - safeB;
  });
  return { soonest: sorted[0] ?? null, others: sorted.slice(1) };
}

/**
 * Scheduled-analysis countdown panel (S5): shows the soonest `next_run_at` job
 * with a live hh:mm:ss React Bits Counter and lists remaining jobs compactly.
 */
export function NextAnalysisBanner() {
  const { data, loading, error, refetch } = useHomeResource<SystemJobsResponse>(
    '/system/jobs',
    'No se pudo consultar el calendario de tareas programadas.',
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const { soonest, others } = useMemo(() => pickSoonestJob(data?.jobs ?? []), [data?.jobs]);
  const countdown = useMemo(() => splitCountdown(soonest?.next_run_at, nowMs), [soonest?.next_run_at, nowMs]);

  const paddedCountdown = `${String(countdown.hours).padStart(2, '0')}:${String(countdown.minutes).padStart(2, '0')}:${String(countdown.seconds).padStart(2, '0')}`;

  return (
    <section
      aria-label="Próximo análisis programado"
      className="rounded-xl border border-hairline/70 bg-surface p-4 md:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <WarmTooltip
            content="Cuenta regresiva hacia la siguiente tarea automática configurada en Faro."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Información de tareas programadas"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconClock aria-hidden="true" size={18} stroke={1.75} />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Próxima ejecución</p>
            {error ? (
              <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-xs text-status-critical">
                <IconAlertTriangle aria-hidden="true" size={15} stroke={1.75} />
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="inline-flex items-center gap-1 rounded border border-hairline bg-surface-2 px-2 py-0.5 text-ink transition hover:border-cobalt/60"
                >
                  <IconRefresh aria-hidden="true" size={12} stroke={1.75} />
                  Reintentar
                </button>
              </div>
            ) : loading ? (
              <div className="mt-1.5 h-5 w-48 animate-pulse rounded bg-surface-2" />
            ) : !data?.data_sufficient || !soonest ? (
              <p className="mt-1 text-sm text-ink-secondary">
                {data?.reason ?? 'No hay tareas programadas registradas por ahora.'}
              </p>
            ) : (
              <>
                <p className="mt-0.5 text-base font-semibold text-ink">{soonest.label}</p>
                <p className="text-xs text-ink-secondary">
                  {soonest.schedule_text} · última: {formatRelativeTimeEs(soonest.last_run_at, nowMs)}
                </p>
              </>
            )}
          </div>
        </div>

        {!error && !loading && data?.data_sufficient && soonest ? (
          <div
            aria-label={`Cuenta regresiva para ${soonest.label}: ${paddedCountdown}`}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-hairline/70 bg-inset px-3.5 py-2 text-ink lg:self-auto"
          >
            <Counter
              value={countdown.hours}
              minDigits={2}
              format={{ useGrouping: false }}
              duration={0.45}
              bounce={0.1}
              intro={false}
              motionBlur={false}
              fontSize="1.35rem"
              fontWeight={600}
              textColor="var(--color-ink)"
            />
            <span aria-hidden="true" className="text-lg font-semibold text-ink-muted">
              :
            </span>
            <Counter
              value={countdown.minutes}
              minDigits={2}
              format={{ useGrouping: false }}
              duration={0.45}
              bounce={0.1}
              intro={false}
              motionBlur={false}
              fontSize="1.35rem"
              fontWeight={600}
              textColor="var(--color-ink)"
            />
            <span aria-hidden="true" className="text-lg font-semibold text-ink-muted">
              :
            </span>
            <Counter
              value={countdown.seconds}
              minDigits={2}
              format={{ useGrouping: false }}
              duration={0.45}
              bounce={0.1}
              intro={false}
              motionBlur={false}
              fontSize="1.35rem"
              fontWeight={600}
              textColor="var(--color-beam)"
            />
          </div>
        ) : null}
      </div>

      {!error && !loading && others.length > 0 ? (
        <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-hairline/50 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          {others.map((job) => (
            <li
              key={job.key}
              className="flex flex-col justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs"
            >
              <span className="truncate font-medium text-ink">{job.label}</span>
              <span className="mt-1 text-ink-secondary">
                Próxima: <strong className="font-medium text-ink">{formatRelativeTimeEs(job.next_run_at, nowMs)}</strong>
              </span>
              <span className="text-[11px] text-ink-muted">
                Última: {formatRelativeTimeEs(job.last_run_at, nowMs)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
