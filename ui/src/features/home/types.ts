import type { FinanceHistory, FinanceSummary } from '../finance/types.ts';
import type { Position } from '../investments/api.ts';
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
}

export interface DashboardSignalsResponse {
  as_of: string;
  data_sufficient: boolean;
  reason: string | null;
  promising: DashboardSignalItem[];
  discard: DashboardSignalItem[];
  crypto: DashboardSignalItem[];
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
  disclaimer?: string;
  data_sufficient?: boolean;
  reason?: string | null;
}

export type HomeMarketsOverviewResponse = MarketsOverviewResponse & {
  data_sufficient?: boolean;
  reason?: string | null;
};
