import { IconAlertCircle, IconBellRinging, IconCheck } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { RelativeTime } from '../../../components/ui/Countdown.tsx';
import type { TelegramStatusResponse } from '../../home/types.ts';
import {
  formatAbsoluteEsMx,
  formatNotificationKind,
  formatNotificationStatus,
  formatNotificationTitle,
} from '../format.ts';

export function TelegramRecentNotificationsSection({
  status,
  statusLoading,
}: {
  status: TelegramStatusResponse | null;
  statusLoading: boolean;
}) {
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
          <p className="text-xs text-ink-secondary">Últimas alertas enviadas al chat configurado.</p>
        </div>
      </div>

      {statusLoading && !status ? (
        <div className="mt-4 h-28 animate-pulse rounded-lg border border-hairline/50 bg-surface-2" />
      ) : !status || status.recent_notifications.length === 0 ? (
        <p className="mt-4 rounded-lg border border-hairline/50 bg-surface-2/60 p-4 text-sm text-ink-secondary">
          Aún no hay notificaciones enviadas por Telegram.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-hairline/60">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-inset text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              <tr>
                <th scope="col" className="px-3.5 py-2.5">
                  Fecha
                </th>
                <th scope="col" className="px-3.5 py-2.5">
                  Regla
                </th>
                <th scope="col" className="px-3.5 py-2.5">
                  Mensaje
                </th>
                <th scope="col" className="px-3.5 py-2.5 text-right">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/50 bg-surface">
              {status.recent_notifications.map((item, idx) => {
                const badge = formatNotificationStatus(item.status);
                const badgeClass =
                  badge.tone === 'good'
                    ? 'border-status-good/40 bg-status-good/10 text-status-good'
                    : badge.tone === 'critical'
                      ? 'border-status-critical/40 bg-status-critical/10 text-status-critical'
                      : 'border-hairline bg-surface-2 text-ink-secondary';

                return (
                  <tr
                    key={`${item.created_at ?? 'unknown'}-${item.kind}-${idx}`}
                    className="transition hover:bg-surface-2/50"
                  >
                    <td className="whitespace-nowrap px-3.5 py-3 align-top">
                      <p className="font-medium text-ink">
                        <RelativeTime iso={item.created_at} />
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {formatAbsoluteEsMx(item.created_at)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 align-top text-ink-secondary">
                      {formatNotificationKind(item.kind)}
                    </td>
                    <td className="px-3.5 py-3 align-top text-ink">{formatNotificationTitle(item.title)}</td>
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
      )}
    </section>
  );
}
