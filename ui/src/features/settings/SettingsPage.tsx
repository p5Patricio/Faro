import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import type { SystemJobsResponse } from '../home/types.ts';
import { LocalNewsSection } from './LocalNewsSection.tsx';
import { TelegramSettings } from '../telegram/TelegramPage.tsx';

interface AiModelUsage {
  role: string;
  model: string;
  used_today: number;
  budget: number;
  rpm: number;
}

interface AiStatusResponse {
  configured: boolean;
  models: AiModelUsage[];
  window_timezone: string;
}

const dateTime = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

function formatWhen(iso: string | null): string {
  if (!iso) return 'Sin registro';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'Sin registro' : dateTime.format(date);
}

function AiUsageSection() {
  const query = useQuery<AiStatusResponse>({
    queryKey: queryKeys.ai.status(),
    queryFn: async ({ signal }) => (await axios.get<AiStatusResponse>(`${API_BASE_URL}/ai/status`, { signal })).data,
  });
  const data = query.data;

  return (
    <Panel title={<h2 className="text-base font-semibold text-ink">Uso de IA</h2>}>
      {query.isLoading ? (
        <SkeletonLines />
      ) : query.error ? (
        <p role="alert" className="text-sm text-ink-secondary">
          {apiErrorDetail(query.error, 'No se pudo consultar el uso de IA.')}
        </p>
      ) : data ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            {data.configured
              ? 'La clave de Gemini está configurada. Solo se envían datos públicos de mercado y noticias.'
              : 'La IA no está configurada: falta la clave de Gemini en el archivo .env.'}
          </p>
          <ul className="space-y-3">
            {data.models.map((model) => {
              const pct = model.budget > 0 ? Math.min(100, (model.used_today / model.budget) * 100) : 0;
              return (
                <li key={model.role}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-ink">{model.model}</span>
                    <span className="tabular-nums text-ink-secondary">
                      {model.used_today} de {model.budget} hoy
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Uso diario de ${model.model}`}
                    aria-valuemin={0}
                    aria-valuemax={model.budget}
                    aria-valuenow={model.used_today}
                    className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-inset"
                  >
                    <div
                      className={pct >= 90 ? 'h-full bg-status-warning' : 'h-full bg-cobalt'}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-ink-muted">El conteo diario se reinicia según la zona horaria {data.window_timezone}.</p>
        </div>
      ) : null}
    </Panel>
  );
}

function ScheduledJobsSection() {
  const query = useQuery<SystemJobsResponse>({
    queryKey: queryKeys.system.jobs(),
    queryFn: async ({ signal }) =>
      (await axios.get<SystemJobsResponse>(`${API_BASE_URL}/system/jobs`, { signal })).data,
  });
  const data = query.data;

  return (
    <Panel title={<h2 className="text-base font-semibold text-ink">Tareas programadas</h2>}>
      {query.isLoading ? (
        <SkeletonLines />
      ) : query.error ? (
        <p role="alert" className="text-sm text-ink-secondary">
          {apiErrorDetail(query.error, 'No se pudo consultar las tareas programadas.')}
        </p>
      ) : data && data.jobs.length > 0 ? (
        <ul className="divide-y divide-hairline/70">
          {data.jobs.map((job) => (
            <li key={job.key} className="grid gap-1 py-2 text-sm sm:grid-cols-[1fr_auto_auto] sm:gap-6">
              <span className="font-medium text-ink">
                {job.label} <span className="font-normal text-ink-muted">· {job.schedule_text}</span>
              </span>
              <span className="text-ink-secondary">Última: {formatWhen(job.last_run_at)}</span>
              <span className="text-ink-secondary">Próxima: {formatWhen(job.next_run_at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-secondary">{data?.reason ?? 'Todavía no hay tareas programadas.'}</p>
      )}
    </Panel>
  );
}

/** Ajustes: Telegram bot, AI usage and scheduled jobs. */
export function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-ink">Ajustes</h1>
      <TelegramSettings embedded />
      <AiUsageSection />
      <LocalNewsSection />
      <ScheduledJobsSection />
    </div>
  );
}
