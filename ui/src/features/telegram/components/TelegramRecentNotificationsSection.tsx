import { useMemo } from 'react';
import { IconAlertCircle, IconBellRinging, IconCheck } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import type { TelegramStatusResponse } from '../../home/types.ts';
import {
  formatAbsoluteEsMx,
  formatNotificationKind,
  formatNotificationStatus,
  formatTimeEsMx,
  groupNotificationsByDayAndAlert,
} from '../format.ts';

export function TelegramRecentNotificationsSection({
  status,
  statusLoading,
}: {
  status: TelegramStatusResponse | null;
  statusLoading: boolean;
}) {
  const dayGroups = useMemo(
    () => groupNotificationsByDayAndAlert(status?.recent_notifications ?? []),
    [status?.recent_notifications],
  );

  return (
    <section
      aria-labelledby="telegram-recent-heading"
      className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
    >
      <div className="flex items-center gap-3">
        <WarmTooltip
          content="Historial de las últimas alertas intentadas o enviadas por Telegram."
          side="top"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <span
            tabIndex={0}
            aria-label="Historial de notificaciones recientes"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
          >
            <IconBellRinging aria-hidden="true" size={18} stroke={1.75} />
          </span>
        </WarmTooltip>
        <div>
          <h2 id="telegram-recent-heading" className="text-base font-semibold text-ink">
            Notificaciones recientes
          </h2>
          <p className="text-xs text-ink-secondary">Últimas alertas agrupadas por día y tipo de aviso.</p>
        </div>
      </div>

      {statusLoading && !status ? (
        <div className="mt-4 h-28 animate-pulse rounded-lg border border-hairline/50 bg-surface-2" />
      ) : dayGroups.length === 0 ? (
        <p className="mt-4 rounded-lg border border-hairline/50 bg-surface-2/60 p-4 text-sm text-ink-secondary">
          Aún no hay notificaciones enviadas por Telegram.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {dayGroups.map((day) => (
            <div key={day.dayKey} className="space-y-2">
              <h3 className="text-xs font-semibold text-ink-secondary">{day.heading}</h3>
              <div className="overflow-x-auto rounded-lg border border-hairline/60">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-inset text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="px-3.5 py-2">
                        Hora
                      </th>
                      <th scope="col" className="px-3.5 py-2">
                        Regla
                      </th>
                      <th scope="col" className="px-3.5 py-2">
                        Alerta
                      </th>
                      <th scope="col" className="px-3.5 py-2 text-right">
                        Estado
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline/50 bg-surface">
                    {day.alerts.map((group) => {
                      const badge = formatNotificationStatus(group.status);
                      const badgeClass =
                        badge.tone === 'good'
                          ? 'border-status-good/40 bg-status-good/10 text-status-good'
                          : badge.tone === 'critical'
                            ? 'border-status-critical/40 bg-status-critical/10 text-status-critical'
                            : 'border-hairline bg-surface-2 text-ink-secondary';

                      return (
                        <tr key={group.key} className="transition hover:bg-surface-2/50">
                          <td className="whitespace-nowrap px-3.5 py-3 align-top">
                            <time
                              dateTime={group.latestAt ?? undefined}
                              title={formatAbsoluteEsMx(group.latestAt)}
                              className="font-medium tabular-nums text-ink"
                            >
                              {formatTimeEsMx(group.latestAt)}
                            </time>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 align-top text-ink-secondary">
                            {formatNotificationKind(group.kind)}
                          </td>
                          <td className="px-3.5 py-3 align-top text-ink">
                            {group.count === 1 ? (
                              <span>{group.singleTitle}</span>
                            ) : (
                              <div className="space-y-1.5">
                                <p className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                                  <span>{group.label}</span>
                                  {group.tickers.length === 0 ? (
                                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
                                      {group.count} avisos
                                    </span>
                                  ) : null}
                                </p>
                                {group.tickers.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {group.tickers.map((ticker) => (
                                      <span
                                        key={ticker}
                                        className="rounded border border-hairline/70 bg-inset px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary"
                                      >
                                        {ticker}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                            <WarmTooltip
                              content={
                                badge.tone === 'good'
                                  ? 'Notificación entregada correctamente.'
                                  : badge.tone === 'critical'
                                    ? 'No se pudo entregar esta notificación.'
                                    : `Estado reportado: ${badge.label}.`
                              }
                              side="left"
                              surfaceColor="var(--color-ink)"
                              inkColor="var(--color-canvas)"
                            >
                              <span
                                tabIndex={0}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 ${badgeClass}`}
                              >
                                {badge.tone === 'good' ? (
                                  <IconCheck aria-hidden="true" size={12} stroke={2} />
                                ) : badge.tone === 'critical' ? (
                                  <IconAlertCircle aria-hidden="true" size={12} stroke={2} />
                                ) : null}
                                {badge.label}
                              </span>
                            </WarmTooltip>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
