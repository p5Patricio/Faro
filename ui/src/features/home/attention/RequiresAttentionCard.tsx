import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { IconAlertTriangle, IconBellRinging, IconCircleCheck, IconInfoCircle } from '@tabler/icons-react';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { fetchRetentions, type RetentionsYear } from '../../investments/api.ts';
import { DashboardCard } from '../components/DashboardCard.tsx';
import { useHomeResource } from '../hooks/useHomeResource.ts';
import type {
  DashboardCryptoResponse,
  DashboardSignalsResponse,
  NewsResponse,
  SystemJobsResponse,
  TelegramStatusResponse,
} from '../types.ts';
import {
  buildAttentionItems,
  type AiStatusResponse,
  type AttentionInputs,
  type SourceResult,
} from './buildAttentionItems.ts';

function toSource<T>(r: { data: T | null; error: string | null }): SourceResult<T> {
  return { data: r.data, error: r.error };
}

/** "Requiere atención": built only from endpoints the other Inicio cards already request. */
export function RequiresAttentionCard({ className }: { className?: string }) {
  const jobs = useHomeResource<SystemJobsResponse>('/system/jobs', 'No se pudo consultar las tareas programadas.');
  const crypto = useHomeResource<DashboardCryptoResponse>('/dashboard/crypto', 'No se pudieron cargar las criptomonedas.', undefined);
  const news = useHomeResource<NewsResponse>('/news', 'No se pudieron cargar las noticias.', { limit: 8 });
  const signals = useHomeResource<DashboardSignalsResponse>('/dashboard/signals', 'No se pudieron cargar las señales.', { limit: 5 });
  const telegram = useHomeResource<TelegramStatusResponse>('/telegram/status', 'No se pudo consultar el bot de Telegram.');
  const ai = useHomeResource<AiStatusResponse>('/ai/status', 'No se pudo consultar el estado de la IA.');
  const year = new Date().getFullYear() - 1;
  const retentionsQuery = useQuery<RetentionsYear>({
    queryKey: queryKeys.investments.retentions(year),
    queryFn: ({ signal }) => fetchRetentions(year, signal),
  });

  const loading =
    jobs.loading || crypto.loading || news.loading || signals.loading || telegram.loading || ai.loading || retentionsQuery.isLoading;
  const retentionsError = retentionsQuery.error
    ? apiErrorDetail(retentionsQuery.error, 'No se pudieron consultar las constancias.')
    : null;
  const retentionsData = retentionsQuery.data ?? null;

  const checkedAt = useMemo(() => new Date(), [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const inputs: AttentionInputs = {
    jobs: toSource(jobs),
    crypto: toSource(crypto),
    news: toSource(news),
    signals: toSource(signals),
    telegram: toSource(telegram),
    ai: toSource(ai),
    retentions: { data: retentionsData, error: retentionsError },
  };
  const { items, hiddenCount, unavailable } = buildAttentionItems(inputs, checkedAt);
  const allGood = items.length === 0 && unavailable.length === 0;

  return (
    <DashboardCard
      title="Requiere atención"
      icon={<IconBellRinging aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Pendientes que Faro detecta con los datos que ya consulta: tareas, datos viejos, configuración e importaciones."
      to="/telegram"
      linkLabel="Ver bot y tareas"
      loading={loading}
      className={className}
    >
      {allGood ? (
        <p className="flex items-center gap-2 text-sm text-ink-secondary">
          <IconCircleCheck aria-hidden="true" size={16} className="text-status-positive" />
          <span>
            Todo en orden: no hay pendientes. Revisado a las {checkedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}.
          </span>
        </p>
      ) : (
        <div className="space-y-3">
          {items.length > 0 ? (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    to={item.to}
                    className="flex items-start gap-2 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs transition hover:border-cobalt/60 focus-ring touch-target"
                  >
                    {item.severity === 'warning' ? (
                      <IconAlertTriangle aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-status-critical" />
                    ) : (
                      <IconInfoCircle aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
                    )}
                    <span className="min-w-0">
                      <span className={'block font-medium text-ink'}>
                        <span className="sr-only">{item.severity === 'warning' ? 'Aviso: ' : 'Nota: '}</span>
                        {item.title}
                      </span>
                      <span className="block text-ink-secondary">{item.why}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {hiddenCount > 0 ? <p className="text-xs text-ink-muted">y {hiddenCount} más</p> : null}
          {unavailable.length > 0 ? (
            <ul className="space-y-1 text-xs text-ink-secondary">
              {unavailable.map((u) => (
                <li key={u.source} title={u.detail}>
                  No se pudo revisar: {u.label}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </DashboardCard>
  );
}
