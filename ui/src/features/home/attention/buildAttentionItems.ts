import type { RetentionsYear } from '../../investments/api.ts';
import type {
  DashboardCryptoResponse,
  DashboardSignalsResponse,
  NewsResponse,
  SystemJobsResponse,
  TelegramStatusResponse,
} from '../types.ts';

export interface AiStatusResponse {
  configured: boolean;
}

export type AttentionSeverity = 'warning' | 'info';

export interface AttentionItem {
  id: string;
  severity: AttentionSeverity;
  title: string;
  why: string;
  to: string;
}

export interface SourceResult<T> {
  data: T | null;
  /** API detail when the request failed; `null` when it answered. */
  error: string | null;
}

export interface AttentionInputs {
  jobs: SourceResult<SystemJobsResponse>;
  crypto: SourceResult<DashboardCryptoResponse>;
  news: SourceResult<NewsResponse>;
  signals: SourceResult<DashboardSignalsResponse>;
  telegram: SourceResult<TelegramStatusResponse>;
  ai: SourceResult<AiStatusResponse>;
  retentions: SourceResult<RetentionsYear>;
}

export type AttentionSourceKey = keyof AttentionInputs;

export const SOURCE_LABELS: Record<AttentionSourceKey, string> = {
  jobs: 'tareas programadas',
  crypto: 'precios de cripto',
  news: 'noticias',
  signals: 'señales',
  telegram: 'bot de Telegram',
  ai: 'estado de la IA',
  retentions: 'constancias',
};

export interface AttentionResult {
  /** At most `MAX_ATTENTION_ITEMS`, sorted by severity then title. */
  items: AttentionItem[];
  hiddenCount: number;
  unavailable: { source: AttentionSourceKey; label: string; detail: string }[];
}

export const MAX_ATTENTION_ITEMS = 6;

const HOUR_MS = 3_600_000;
/** Same 24 h threshold the crypto card's DataBadge uses. */
const CRYPTO_STALE_HOURS = 24;
const NEWS_STALE_HOURS = 24;
/** The prediction run is daily; two days tolerates a missed morning. */
const PREDICTIONS_STALE_HOURS = 48;
/** Expected hours between runs; a job is late after twice this (job keys of `/api/system/jobs`). */
const JOB_INTERVAL_HOURS: Record<string, number> = {
  daily_cycle: 24,
  weekly_retrain: 168,
  fundamental_ingestion: 168,
};
const JOB_FAILURE_WINDOW_HOURS = 24;

function ageHours(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : (nowMs - ms) / HOUR_MS;
}

function newest(values: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    const ms = value ? Date.parse(value) : Number.NaN;
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      best = value ?? null;
    }
  }
  return best;
}

function jobItems(inputs: AttentionInputs, nowMs: number): AttentionItem[] {
  const items: AttentionItem[] = [];
  const failures = (inputs.telegram.data?.recent_notifications ?? []).filter((n) => {
    const age = ageHours(n.created_at, nowMs);
    return n.kind === 'job_failure' && age !== null && age <= JOB_FAILURE_WINDOW_HOURS;
  });
  if (failures.length > 0) {
    items.push({
      id: 'job-failure',
      severity: 'warning',
      title: 'Una tarea programada falló',
      why: `En las últimas 24 horas se avisó de ${failures.length === 1 ? 'un fallo' : `${failures.length} fallos`}: ${failures[0]?.title ?? 'sin detalle'}.`,
      to: '/telegram',
    });
  }
  for (const job of inputs.jobs.data?.jobs ?? []) {
    const interval = JOB_INTERVAL_HOURS[job.key];
    const age = ageHours(job.last_run_at, nowMs);
    if (interval !== undefined && age !== null && age > interval * 2) {
      items.push({
        id: `job-late-${job.key}`,
        severity: 'info',
        title: `${job.label} va atrasada`,
        why: `Su última ejecución fue hace más de ${Math.floor(age / 24)} días y se espera: ${job.schedule_text.toLowerCase()}.`,
        to: '/telegram',
      });
    }
  }
  return items;
}

function staleItems(inputs: AttentionInputs, nowMs: number): AttentionItem[] {
  const items: AttentionItem[] = [];
  const cryptoAge = ageHours(newest((inputs.crypto.data?.items ?? []).map((i) => i.as_of)), nowMs);
  if (cryptoAge !== null && cryptoAge > CRYPTO_STALE_HOURS) {
    items.push({
      id: 'stale-crypto',
      severity: 'info',
      title: 'Precios de cripto desactualizados',
      why: 'El último precio guardado tiene más de un día.',
      to: '/mercados',
    });
  }
  const news = inputs.news.data;
  const newsAge = ageHours(newest((news?.items ?? []).map((i) => i.published_at)), nowMs);
  if (news?.configured && newsAge !== null && newsAge > NEWS_STALE_HOURS) {
    items.push({
      id: 'stale-news',
      severity: 'info',
      title: 'Noticias desactualizadas',
      why: 'La noticia más reciente tiene más de un día.',
      to: '/mercados',
    });
  }
  const s = inputs.signals.data;
  const predictedAge = ageHours(
    newest([...(s?.promising ?? []), ...(s?.discard ?? []), ...(s?.crypto ?? [])].map((i) => i.predicted_at)),
    nowMs,
  );
  if (predictedAge !== null && predictedAge > PREDICTIONS_STALE_HOURS) {
    items.push({
      id: 'stale-predictions',
      severity: 'info',
      title: 'Señales desactualizadas',
      why: 'La última predicción tiene más de dos días.',
      to: '/mercados',
    });
  }
  return items;
}

function configItems(inputs: AttentionInputs): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (inputs.ai.data && !inputs.ai.data.configured) {
    items.push({
      id: 'config-gemini',
      severity: 'info',
      title: 'Falta configurar Gemini',
      why: 'Sin la clave de Gemini no se puede analizar el sentimiento de las noticias.',
      to: '/telegram',
    });
  }
  if (inputs.telegram.data && !inputs.telegram.data.configured) {
    items.push({
      id: 'config-telegram',
      severity: 'info',
      title: 'Falta configurar Telegram',
      why: 'Sin el bot de Telegram no se registran gastos desde el celular ni llegan avisos.',
      to: '/telegram',
    });
  }
  if (inputs.news.data && !inputs.news.data.configured) {
    items.push({
      id: 'config-finnhub',
      severity: 'info',
      title: 'Falta configurar Finnhub',
      why: 'Sin esa fuente no se descargan noticias del mercado.',
      to: '/mercados',
    });
  }
  return items;
}

function constanciaItems(inputs: AttentionInputs, now: Date): AttentionItem[] {
  const data = inputs.retentions.data;
  if (!data || (data.documents ?? []).length > 0) return [];
  if (!(data.reconciliation ?? []).some((row) => row.status === 'sin_constancia')) return [];
  const beforeFeb = now.getTime() < new Date(now.getFullYear(), 1, 1).getTime();
  return [
    {
      id: 'constancia-pending',
      severity: beforeFeb ? 'info' : 'warning',
      title: `Aún no importas la constancia de ${data.year}`,
      why: `Tu libro de inversiones tiene movimientos de ${data.year}, pero no hay constancias importadas para compararlos.`,
      to: '/inversiones',
    },
  ];
}

/** Pure: turns the already-fetched sources into the sorted, capped attention list. */
export function buildAttentionItems(inputs: AttentionInputs, now: Date): AttentionResult {
  const nowMs = now.getTime();
  const all = [
    ...jobItems(inputs, nowMs),
    ...staleItems(inputs, nowMs),
    ...configItems(inputs),
    ...constanciaItems(inputs, now),
  ].sort((a, b) =>
    a.severity === b.severity
      ? a.title.localeCompare(b.title, 'es')
      : a.severity === 'warning'
        ? -1
        : 1,
  );
  const unavailable = (Object.keys(SOURCE_LABELS) as AttentionSourceKey[])
    .filter((key) => inputs[key].error !== null)
    .map((key) => ({ source: key, label: SOURCE_LABELS[key], detail: inputs[key].error ?? '' }));
  return {
    items: all.slice(0, MAX_ATTENTION_ITEMS),
    hiddenCount: Math.max(0, all.length - MAX_ATTENTION_ITEMS),
    unavailable,
  };
}
