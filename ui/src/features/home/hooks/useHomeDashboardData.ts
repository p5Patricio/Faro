import { useEffect, useMemo, useState } from 'react';
import { formatMonth } from '../../finance/lib/format.ts';
import type {
  DashboardCryptoResponse,
  DashboardSignalsResponse,
  HomeFinanceSummaryResponse,
  HomeMarketsOverviewResponse,
  HomePositionsResponse,
  NewsResponse,
  ScheduledJob,
  SystemJobsResponse,
  TelegramStatusResponse,
} from '../types.ts';
import { useHomeResource, type HomeResourceState } from './useHomeResource.ts';

export interface HomeDashboardData {
  jobs: HomeResourceState<SystemJobsResponse>;
  finance: HomeResourceState<HomeFinanceSummaryResponse>;
  positions: HomeResourceState<HomePositionsResponse>;
  signals: HomeResourceState<DashboardSignalsResponse>;
  crypto: HomeResourceState<DashboardCryptoResponse>;
  news: HomeResourceState<NewsResponse>;
  markets: HomeResourceState<HomeMarketsOverviewResponse>;
  telegram: HomeResourceState<TelegramStatusResponse>;
  nowMs: number;
}

export function pickSoonestJob(jobs: ScheduledJob[]): { soonest: ScheduledJob | null; others: ScheduledJob[] } {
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
 * Fetches each home dashboard endpoint once and exposes them independently so both
 * the top Magic Bento summary band and every detail card share loaded data without
 * duplicate requests while still isolating per-card errors and retries.
 */
export function useHomeDashboardData(): HomeDashboardData {
  const currentMonth = useMemo(() => formatMonth(), []);
  const financeParams = useMemo(() => ({ month: currentMonth }), [currentMonth]);
  const signalsParams = useMemo(() => ({ limit: 5 }), []);
  const newsParams = useMemo(() => ({ limit: 8 }), []);

  const jobs = useHomeResource<SystemJobsResponse>(
    '/system/jobs',
    'No se pudo consultar el calendario de tareas programadas.',
  );
  const finance = useHomeResource<HomeFinanceSummaryResponse>(
    '/finance/summary',
    'No se pudo cargar el resumen financiero.',
    financeParams,
  );
  const positions = useHomeResource<HomePositionsResponse>(
    '/investments/positions',
    'No se pudo cargar tu portafolio de inversiones.',
  );
  const signals = useHomeResource<DashboardSignalsResponse>(
    '/dashboard/signals',
    'No se pudieron cargar las señales de acciones.',
    signalsParams,
  );
  const crypto = useHomeResource<DashboardCryptoResponse>(
    '/dashboard/crypto',
    'No se pudieron cargar las criptomonedas.',
  );
  const news = useHomeResource<NewsResponse>(
    '/news',
    'No se pudieron cargar las noticias y el análisis de sentimiento.',
    newsParams,
  );
  const markets = useHomeResource<HomeMarketsOverviewResponse>(
    '/markets/overview',
    'No se pudo cargar el panorama de mercados.',
  );
  const telegram = useHomeResource<TelegramStatusResponse>(
    '/telegram/status',
    'No se pudo consultar el estado del bot de Telegram.',
  );

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return { jobs, finance, positions, signals, crypto, news, markets, telegram, nowMs };
}
