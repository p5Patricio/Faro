import {
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconMessageCheck,
  IconRepeat,
  IconSparkles,
} from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { Countdown, RelativeTime } from '../../../components/ui/Countdown.tsx';
import type { ScheduledJob, TelegramStatusResponse } from '../../home/types.ts';
import { formatAbsoluteEsMx } from '../format.ts';

export function TelegramStatusSection({
  status,
  statusLoading,
  telegramJob,
  jobsLoading,
  jobsError,
}: {
  status: TelegramStatusResponse | null;
  statusLoading: boolean;
  telegramJob: ScheduledJob | null;
  jobsLoading: boolean;
  jobsError: string | null;
}) {
  return (
    <section
      aria-labelledby="telegram-status-heading"
      className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="telegram-status-heading" className="text-base font-semibold text-ink">
          Estado
        </h2>
        {status?.as_of ? (
          <span className="text-xs text-ink-muted">
            Consultado <RelativeTime iso={status.as_of} />
          </span>
        ) : null}
      </div>

      {statusLoading && !status ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-24 animate-pulse rounded-lg border border-hairline/50 bg-surface-2"
            />
          ))}
        </div>
      ) : status ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
          <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">Configuración</span>
              <WarmTooltip
                content={
                  status.configured
                    ? 'TELEGRAM_BOT_TOKEN está presente en el entorno.'
                    : 'TELEGRAM_BOT_TOKEN no está definido en .env.'
                }
                side="top"
                surfaceColor="var(--color-ink)"
                inkColor="var(--color-canvas)"
              >
                <span
                  tabIndex={0}
                  aria-label={status.configured ? 'Bot configurado' : 'Bot no configurado'}
                  className={`inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 ${
                    status.configured ? 'text-status-good' : 'text-status-warning'
                  }`}
                >
                  {status.configured ? (
                    <IconCircleCheck aria-hidden="true" size={18} stroke={1.75} />
                  ) : (
                    <IconCircleX aria-hidden="true" size={18} stroke={1.75} />
                  )}
                </span>
              </WarmTooltip>
            </div>
            <p
              className={`mt-2 text-lg font-semibold ${
                status.configured ? 'text-status-good' : 'text-status-warning'
              }`}
            >
              {status.configured ? 'Configurado' : 'No configurado'}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {status.configured ? 'Token detectado en el servidor' : 'Falta TELEGRAM_BOT_TOKEN'}
            </p>
          </div>

          <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">Última sincronización</span>
              <WarmTooltip
                content="Fecha y hora del último lote de sincronización del bot."
                side="top"
                surfaceColor="var(--color-ink)"
                inkColor="var(--color-canvas)"
              >
                <span
                  tabIndex={0}
                  aria-label="Información de última sincronización"
                  className="inline-flex items-center text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                >
                  <IconClock aria-hidden="true" size={18} stroke={1.75} />
                </span>
              </WarmTooltip>
            </div>
            <p className="mt-2 text-lg font-semibold text-ink">
              <RelativeTime iso={status.last_sync_at} />
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {formatAbsoluteEsMx(status.last_sync_at)}
            </p>
          </div>

          <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">Sincronizaciones (7 d)</span>
              <WarmTooltip
                content="Número de ejecuciones del bot registradas en los últimos 7 días."
                side="top"
                surfaceColor="var(--color-ink)"
                inkColor="var(--color-canvas)"
              >
                <span
                  tabIndex={0}
                  aria-label="Información de sincronizaciones recientes"
                  className="inline-flex items-center text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                >
                  <IconRepeat aria-hidden="true" size={18} stroke={1.75} />
                </span>
              </WarmTooltip>
            </div>
            <p className="mt-2 text-lg font-semibold tabular-nums text-ink">
              {status.syncs_last_7d}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">Lotes procesados en 7 días</p>
          </div>

          <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">Mensajes importados (7 d)</span>
              <WarmTooltip
                content="Movimientos financieros válidos guardados desde Telegram en los últimos 7 días."
                side="top"
                surfaceColor="var(--color-ink)"
                inkColor="var(--color-canvas)"
              >
                <span
                  tabIndex={0}
                  aria-label="Información de mensajes importados"
                  className="inline-flex items-center text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                >
                  <IconMessageCheck aria-hidden="true" size={18} stroke={1.75} />
                </span>
              </WarmTooltip>
            </div>
            <p className="mt-2 text-lg font-semibold tabular-nums text-ink">
              {status.messages_imported_last_7d}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">Registros aplicados al libro</p>
          </div>
        </div>
      ) : null}

      {/* Próxima sincronización (reusing GET /api/system/jobs telegram_bot_sync + React Bits Counter) */}
      <div className="mt-4 flex flex-col gap-3 rounded-lg border border-hairline/60 bg-inset p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <WarmTooltip
            content="Tiempo restante hasta la siguiente consulta programada del bot."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Próxima sincronización programada"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconSparkles aria-hidden="true" size={18} stroke={1.75} />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              Próxima sincronización
            </p>
            {jobsError ? (
              <p className="mt-1 text-xs text-status-critical">{jobsError}</p>
            ) : jobsLoading && !telegramJob ? (
              <div className="mt-1.5 h-5 w-44 animate-pulse rounded bg-surface-2" />
            ) : telegramJob ? (
              <>
                <p className="mt-0.5 text-sm font-semibold text-ink">{telegramJob.label}</p>
                <p className="text-xs text-ink-secondary">
                  {telegramJob.schedule_text} · programada para {formatAbsoluteEsMx(telegramJob.next_run_at)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-ink-secondary">
                No se encontró la tarea programada de sincronización del bot.
              </p>
            )}
          </div>
        </div>

        {!jobsError && telegramJob ? (
          <Countdown
            target={telegramJob.next_run_at}
            ariaLabelPrefix="Cuenta regresiva para la próxima sincronización"
            fontSize="1.25rem"
            className="self-start bg-surface sm:self-auto"
            separatorClassName="text-base"
          />
        ) : null}
      </div>
    </section>
  );
}
