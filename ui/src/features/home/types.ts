import type { FinanceHistory, FinanceSummary } from '../finance/types.ts';
import type { Position, Valuation } from '../investments/api.ts';
import type { MarketsOverviewResponse } from '../markets/types.ts';

export interface ScheduledJob {
  key: string;
  label: string;
  schedule_text: string;
  next_run_at: string;
  last_run_at: string | null;
}

export interface SystemJobsResponse {
  as_of: string;
  timezone: string;
  data_sufficient: boolean;
  reason: string | null;
  jobs: ScheduledJob[];
}

export interface DashboardSignalItem {
  ticker: string;
  name: string;
  asset_class: string;
  signal: string;
  confidence: number | null;
  expected_return: number | null;
  predicted_at: string | null;
  license?: 'active' | 'trial' | 'revoked';
}

/** A ticker hidden because its past signals did not beat the S&P 500. */
export interface RevokedSignal {
  ticker: string;
  name: string;
  calls: number;
  mean_excess_pct: number;
}

export interface DashboardSignalsResponse {
  as_of: string;
  data_sufficient: boolean;
  reason: string | null;
  promising: DashboardSignalItem[];
  discard: DashboardSignalItem[];
  crypto: DashboardSignalItem[];
  revoked?: RevokedSignal[];
}

export interface CryptoSummaryItem {
  ticker: string;
  name: string;
  last_close: string | null;
  change_1d_pct: string | null;
  change_7d_pct: string | null;
  as_of: string | null;
  sparkline: string[];
}

export interface DashboardCryptoResponse {
  as_of: string;
  data_sufficient: boolean;
  reason: string | null;
  items: CryptoSummaryItem[];
}

export interface NewsItem {
  ticker: string;
  tickers?: string[];
  headline: string;
  source: string | null;
  sources?: string[];
  url: string | null;
  published_at: string | null;
  sentiment_score: number | null;
  sentiment_label: string | null;
}

export interface SentimentSummary {
  window_days: number;
  positive: number;
  neutral: number;
  negative: number;
  unscored: number;
  total: number;
}

export interface NewsResponse {
  as_of: string;
  data_sufficient: boolean;
  reason: string | null;
  configured: boolean;
  items: NewsItem[];
  sentiment_summary: SentimentSummary;
}

export interface TelegramNotificationRule {
  id: string;
  kind: string;
  name: string;
  enabled: boolean;
}

export interface TelegramNotificationItem {
  created_at: string | null;
  kind: string;
  title: string;
  status: string;
}

export interface TelegramStatusResponse {
  as_of: string;
  data_sufficient: boolean;
  reason: string | null;
  configured: boolean;
  last_sync_at: string | null;
  syncs_last_7d: number;
  messages_imported_last_7d: number;
  notification_rules: TelegramNotificationRule[];
  recent_notifications: TelegramNotificationItem[];
}

export interface FinanceHistoryMonth {
  month: string;
  income_cents: number;
  expense_cents?: number;
  spending_cents?: number;
}

export type HomeFinanceSummaryResponse = Omit<FinanceSummary, 'history'> & {
  data_sufficient?: boolean;
  reason?: string | null;
  history?: FinanceHistory | FinanceHistoryMonth[];
};

export interface HomePositionsResponse {
  positions: Position[];
  valuation?: Valuation | null;
  disclaimer?: string;
  data_sufficient?: boolean;
  reason?: string | null;
}

export type HomeMarketsOverviewResponse = MarketsOverviewResponse & {
  data_sufficient?: boolean;
  reason?: string | null;
};

export interface DigestTheme {
  title_es: string;
  tickers: string[];
  sentiment: 'positive' | 'neutral' | 'negative' | 'mixed' | string;
}

export interface DigestNotableItem {
  ticker: string;
  headline: string;
  why_es: string;
}

export interface DigestSectorNote {
  sector_es: string;
  sentiment: DigestTheme['sentiment'];
  note_es: string;
  headline: string;
  tickers: string[];
}

/** `overall_sentiment` and `sectors` are missing in digests stored before 2026-12-24. */
export interface NewsDigestPayload {
  summary_es: string;
  overall_sentiment?: DigestTheme['sentiment'];
  sectors?: DigestSectorNote[];
  themes: DigestTheme[];
  notable: DigestNotableItem[];
}

export interface AiOutputResponse<TPayload> {
  data_sufficient: boolean;
  reason: string | null;
  model: string | null;
  generated_at: string | null;
  as_of: string | null;
  payload: TPayload | null;
}

export type AiNewsDigestResponse = AiOutputResponse<NewsDigestPayload>;

export interface DailyAnalysisPromisingItem {
  ticker: string;
  thesis_es: string;
  risks_es: string;
  model_signal: string;
  model_confidence: number | null;
}

export interface DailyAnalysisDiscardItem {
  ticker: string;
  reason_es: string;
  model_signal: string;
  model_confidence: number | null;
}

export interface DailyAnalysisWatchItem {
  ticker: string;
  why_es: string;
}

export interface DailyAnalysisSectorView {
  sector_es: string;
  sentiment: DigestTheme['sentiment'];
  view_es: string;
}

/** `sectors` is missing in analyses stored before 2026-12-24. */
export interface DailyAnalysisPayload {
  sectors?: DailyAnalysisSectorView[];
  headline_es: string;
  briefing_es: string;
  promising: DailyAnalysisPromisingItem[];
  discard: DailyAnalysisDiscardItem[];
  macro_view_es: string;
  watch_list: DailyAnalysisWatchItem[];
  disclaimer_es: string;
}

export type AiDailyAnalysisResponse = AiOutputResponse<DailyAnalysisPayload>;

export interface AiScoreSide {
  evaluated: number;
  hits: number;
  hit_rate: number | null;
  avg_return_pct: number | null;
  avg_excess_pct: number | null;
}

export interface AiScorecardResponse {
  horizon_days: number;
  analyses: number;
  pending: number;
  promising: AiScoreSide;
  discard: AiScoreSide;
  note: string;
}
