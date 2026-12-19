import { IconBrandTelegram, IconInfoCircle } from '@tabler/icons-react';
import { formatRelativeTimeEs } from '../../format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { TelegramStatusResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

export function TelegramStatusCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<TelegramStatusResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<TelegramStatusResponse>(
    '/telegram/status',
    'No se pudo consultar el estado del bot de Telegram.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const emptyReason = !loading && !error && !data ? 'Sin información del bot de Telegram por ahora.' : null;

  return (
    <DashboardCard
      title="Bot de Telegram"
      icon={<IconBrandTelegram aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Estado del bot de Telegram, última sincronización y actividad de los últimos 7 días."
      to="/telegram"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {data ? (
        <div className="space-y-3">
          <dl className="grid grid-cols-1 gap-2">
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Configurado</dt>
              <dd className={`font-semibold ${data.configured ? 'text-status-good' : 'text-status-warning'}`}>
                {data.configured ? 'Sí' : 'No'}
              </dd>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Última sincronización</dt>
              <dd className="font-medium text-ink">{formatRelativeTimeEs(data.last_sync_at)}</dd>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Sincronizaciones (7 d)</dt>
              <dd className="font-semibold tabular-nums text-ink">{data.syncs_last_7d ?? 0}</dd>
            </div>
          </dl>

          {!data.data_sufficient && data.reason ? (
            <div className="flex items-start gap-2 rounded-lg border border-dashed border-hairline/80 bg-inset/60 p-3 text-xs text-ink-secondary">
              <IconInfoCircle aria-hidden="true" size={15} stroke={1.75} className="mt-0.5 shrink-0 text-ink-muted" />
              <p className="leading-relaxed">{data.reason}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </DashboardCard>
  );
}
