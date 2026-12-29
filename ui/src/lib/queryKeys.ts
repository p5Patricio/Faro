import type { TransactionFilters } from '../features/finance/types.ts';
import type { HeatmapMarket } from '../features/heatmap/types.ts';

function normalizeTransactionFilters(filters: TransactionFilters = {}) {
  return {
    month: filters.month ?? null,
    category_id: filters.category_id ?? null,
    account_id: filters.account_id ?? null,
    limit: filters.limit ?? null,
  };
}

/**
 * Centralized TanStack Query key registry so cache reads, deduplication, and
 * invalidations always agree across features.
 */
export const queryKeys = {
  system: {
    all: ['system'] as const,
    jobs: () => ['system', 'jobs'] as const,
    health: () => ['system', 'health'] as const,
  },
  ai: {
    status: () => ['ai', 'status'] as const,
  },
  telegram: {
    all: ['telegram'] as const,
    status: () => ['telegram', 'status'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    signals: (limit: number) => ['dashboard', 'signals', { limit }] as const,
    crypto: () => ['dashboard', 'crypto'] as const,
    news: (limit: number) => ['dashboard', 'news', { limit }] as const,
  },
  homeResource: (path: string, params?: Record<string, string | number>) =>
    ['home', path, params ?? null] as const,
  markets: {
    all: ['markets'] as const,
    overview: () => ['markets', 'overview'] as const,
    assets: () => ['markets', 'assets'] as const,
    tickerAll: (ticker: string) => ['markets', 'ticker', ticker] as const,
    prices: (ticker: string, limit = 240) => ['markets', 'ticker', ticker, 'prices', { limit }] as const,
    analysis: (ticker: string) => ['markets', 'ticker', ticker, 'analysis'] as const,
    analystConsensus: (ticker: string) => ['markets', 'ticker', ticker, 'analyst-consensus'] as const,
    predictions: (ticker: string, limit = 8) => ['markets', 'ticker', ticker, 'predictions', { limit }] as const,
    feedback: (ticker: string, limit = 250) => ['markets', 'ticker', ticker, 'feedback', { limit }] as const,
    company: (ticker: string) => ['markets', 'ticker', ticker, 'company'] as const,
    alerts: (ticker: string) => ['markets', 'ticker', ticker, 'alerts'] as const,
    backtests: (ticker: string, limit = 5) => ['markets', 'ticker', ticker, 'backtests', { limit }] as const,
    paperTrading: (ticker: string, limit = 250) =>
      ['markets', 'ticker', ticker, 'paper-trading', { limit }] as const,
    paperTradingRuns: (ticker: string, limit = 8) =>
      ['markets', 'ticker', ticker, 'paper-trading-runs', { limit }] as const,
    riskProfile: (scopeType: string, scopeValue: string) =>
      ['markets', 'risk-profile', { scopeType, scopeValue }] as const,
  },
  macro: {
    all: ['macro'] as const,
    overview: () => ['macro', 'overview'] as const,
    countries: () => ['macro', 'countries'] as const,
  },
  etfGuide: () => ['etf-guide'] as const,
  heatmap: {
    all: ['heatmap'] as const,
    market: (market: HeatmapMarket) => ['heatmap', market] as const,
  },
  finance: {
    spaces: () => ['finance-spaces'] as const,
    all: (space: string) => ['finance', space] as const,
    summaries: (space: string) => ['finance', space, 'summary'] as const,
    summary: (space: string, month: string) => ['finance', space, 'summary', month] as const,
    categories: (space: string) => ['finance', space, 'categories'] as const,
    accounts: (space: string) => ['finance', space, 'accounts'] as const,
    transactionsAll: (space: string) => ['finance', space, 'transactions'] as const,
    transactions: (space: string, filters: TransactionFilters = {}) =>
      ['finance', space, 'transactions', normalizeTransactionFilters(filters)] as const,
    netWorthAll: (space: string) => ['finance', space, 'net-worth'] as const,
    netWorth: (space: string, limit = 24) => ['finance', space, 'net-worth', { limit }] as const,
    recurringBillsAll: (space: string) => ['finance', space, 'recurring-bills'] as const,
    recurringBills: (space: string, includeInactive = false) =>
      ['finance', space, 'recurring-bills', { includeInactive }] as const,
    goals: (space: string) => ['finance', space, 'goals'] as const,
    cfdiAll: () => ['finance', 'cfdi'] as const,
    cfdi: (year: number) => ['finance', 'cfdi', year] as const,
  },
  personalInflation: () => ['finance', 'personal-inflation'] as const,
  taxCalendar: () => ['finance', 'tax-calendar'] as const,
  journal: {
    all: ['journal'] as const,
  },
  botLab: {
    costs: (amountCents: number, purchases: number, market: string) =>
      ['bot-lab', 'costs', amountCents, purchases, market] as const,
  },
  simulator: {
    all: ['simulator'] as const,
    portfolios: () => ['simulator', 'portfolios'] as const,
    portfolio: (id: string) => ['simulator', 'portfolio', id] as const,
    projection: (id: string, years: number) => ['simulator', 'projection', id, years] as const,
    valuation: (id: string) => ['simulator', 'valuation', id] as const,
  },
  investments: {
    all: ['investments'] as const,
    accounts: () => ['investments', 'accounts'] as const,
    positions: () => ['investments', 'positions'] as const,
    performance: () => ['investments', 'performance'] as const,
    planAll: () => ['investments', 'plan'] as const,
    plan: (amountCents: number | null) => ['investments', 'plan', amountCents] as const,
    transactions: () => ['investments', 'transactions'] as const,
    worksheet: (year: number) => ['investments', 'worksheet', year] as const,
    ledger: (year: number) => ['investments', 'ledger', year] as const,
    retentionsAll: () => ['investments', 'retentions'] as const,
    retentions: (year: number) => ['investments', 'retentions', year] as const,
  },
} as const;
