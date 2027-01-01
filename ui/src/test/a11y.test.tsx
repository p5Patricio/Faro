import { screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { axe } from 'vitest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceDashboard } from '../features/finance/FinanceDashboard.tsx';
import { HeatmapDashboard } from '../features/heatmap/HeatmapDashboard.tsx';
import { HeatmapPage } from '../features/heatmap/HeatmapPage.tsx';
import { HomePage } from '../features/home/HomePage.tsx';
import { InvestmentsDashboard } from '../features/investments/InvestmentsDashboard.tsx';
import { ScreenerPage } from '../features/screener/ScreenerPage.tsx';
import { MacroPage } from '../features/macro/MacroPage.tsx';
import { MarketsPage } from '../features/markets-detail/MarketsPage.tsx';
import { MarketsOverview } from '../features/markets/MarketsOverview.tsx';
import { TelegramPage } from '../features/telegram/TelegramPage.tsx';
import { renderWithQuery } from './renderWithQuery.tsx';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    isAxiosError: (error: { isAxiosError?: boolean }) => Boolean(error?.isAxiosError),
  },
}));

const NOW = '2026-11-28T15:00:00-06:00';
const EARLIER = '2026-11-28T13:00:00-06:00';

const emptyBuckets = {
  necesidad: { actual_cents: 200_000, target_cents: 500_000 },
  deseo: { actual_cents: 100_000, target_cents: 300_000 },
  ahorro_inversion: { actual_cents: 150_000, target_cents: 200_000 },
  sin_categoria: { actual_cents: 50_000 },
};

const FINANCE_SUMMARY = {
  month: '2026-11',
  monthly_summary: {
    data_sufficient: true,
    income_cents: 1_000_000,
    expense_cents: 500_000,
    spending_cents: 350_000,
    saved_cents: 150_000,
    net_cents: 650_000,
    savings_rate_pct: 15,
    buckets: emptyBuckets,
    converted_transactions: 5,
    unconverted_transactions: 0,
  },
  category_breakdown: [
    { category_id: 'c1', category_name: 'Alimentación', slug: 'alimentacion', emoji: '🍽', bucket: 'necesidad', actual_cents: 200_000, budget_cents: 300_000 },
    { category_id: 'c2', category_name: 'Entretenimiento', slug: 'entretenimiento', emoji: '🎬', bucket: 'deseo', actual_cents: 100_000, budget_cents: null },
    { category_id: 'c3', category_name: 'Ahorro e inversión', slug: 'ahorro-inversion', emoji: '💰', bucket: 'ahorro_inversion', actual_cents: 150_000, budget_cents: null },
    { category_id: null, category_name: 'Sin categoría', slug: null, emoji: null, bucket: 'sin_categoria', actual_cents: 50_000, budget_cents: null },
  ],
  history: { months_used: 0, months_considered: 3, min_transactions_per_month: 5, unconverted_transactions: 0 },
  net_worth: {
    data_sufficient: false,
    snapshot_date: null,
    total_assets_cents: null,
    total_liabilities_cents: null,
    net_worth_cents: null,
    liquid_assets_cents: null,
    liquid_items_count: 0,
    unclassified_items_count: 0,
    liquidity_flags_available: true,
  },
  emergency_fund: { data_sufficient: false, months_covered: null, target_min_months: 3, target_max_months: 6, status: 'below' },
  fire_number: { data_sufficient: false, target_cents: 0, progress_pct: null },
  investable_surplus: {
    data_sufficient: false,
    surplus_cents: 0,
    reason: 'building_emergency_fund',
    available_cents: 650_000,
    shortfall_cents: 0,
    income_cents: 1_000_000,
    spending_cents: 350_000,
    saved_cents: 150_000,
  },
  subscriptions: { data_sufficient: true, annual_total_cents: 0, monthly_average_cents: 0, bills: [], unconverted_bills: 0 },
  cash_flow_forecast: {
    data_sufficient: true,
    horizon_days: 30,
    income_data_sufficient: false,
    expected_income_cents: null,
    committed_bills_cents: 200_000,
    overdue_bills_cents: 100_000,
    overdue_bills_count: 1,
    projected_net_cents: null,
  },
};

const JOBS = {
  as_of: NOW,
  timezone: 'America/Mexico_City',
  data_sufficient: true,
  reason: null,
  jobs: [
    { key: 'daily_backup', label: 'Respaldo diario', schedule_text: 'Todos los días a las 21:00', next_run_at: '2026-11-28T19:00:00-06:00', last_run_at: null },
    { key: 'telegram_bot_sync', label: 'Sincronización del bot', schedule_text: 'Cada 15 minutos', next_run_at: '2026-11-28T15:15:00-06:00', last_run_at: EARLIER },
  ],
};

const TELEGRAM = {
  as_of: NOW,
  data_sufficient: true,
  reason: null,
  configured: true,
  last_sync_at: EARLIER,
  syncs_last_7d: 14,
  messages_imported_last_7d: 29,
  notification_rules: [
    { id: '11111111-1111-1111-1111-111111111111', kind: 'signal_transition', name: 'Cambio de señal', enabled: true },
    { id: '22222222-2222-2222-2222-222222222222', kind: 'job_failure', name: 'Fallo de tarea programada', enabled: false },
  ],
  recent_notifications: [{ created_at: EARLIER, kind: 'signal_transition', title: 'MSFT cambió a BUY', status: 'sent' }],
};

const MARKETS_OVERVIEW = {
  as_of: NOW,
  groups: [
    {
      key: 'indices',
      label: 'Índices',
      items: [{ ticker: '^GSPC', name: 'S&P 500', last: 6010.25, change_pct: 0.85, as_of: '2026-11-28', stale: false, currency: null, unit: 'points' }],
    },
    {
      key: 'commodities',
      label: 'Materias primas',
      items: [{ ticker: 'CL=F', name: 'Petróleo WTI', last: 71.5, change_pct: -0.87, as_of: '2026-11-25', stale: true, currency: 'USD', unit: 'price' }],
    },
  ],
};

const MACRO = {
  as_of: NOW,
  sections: [
    {
      key: 'inflation',
      label: 'Inflación',
      items: [
        {
          series_id: 'MX_INPC_ANNUAL',
          label: 'Inflación anual México (INPC)',
          country: 'MX',
          unit: 'percent',
          frequency: 'monthly',
          source: 'Banxico',
          status: 'ok',
          latest: { date: '2026-09-15', value: 4.21 },
          previous: { date: '2026-08-31', value: 4.09 },
          history: [
            { date: '2026-07-15', value: 4.4 },
            { date: '2026-08-31', value: 4.09 },
            { date: '2026-09-15', value: 4.21 },
          ],
        },
        { series_id: 'MX_TIIE_28', label: 'TIIE a 28 días', country: 'MX', unit: 'percent', frequency: 'daily', source: 'Banxico', status: 'not_configured', latest: null, previous: null, history: [] },
      ],
    },
  ],
  real_rate: { cetes_364d: 7.1, inflation: 3.85, real_rate: 3.15 },
};

const HEATMAP = [
  { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Information Technology', market_cap: 3_000_000_000_000, change_pct: 1.23, price: 220.5, currency: 'USD' },
  { ticker: 'MSFT', name: 'Microsoft Corp.', sector: 'Information Technology', market_cap: 2_800_000_000_000, change_pct: -0.87, price: 480.1, currency: 'USD' },
  { ticker: 'JNJ', name: 'Johnson & Johnson', sector: 'Health Care', market_cap: 400_000_000_000, change_pct: 0.1, price: 160, currency: 'USD' },
];

const POSITIONS = {
  disclaimer: 'Informativo: no es un cálculo de impuestos.',
  positions: [
    { account_id: 'a1', account_name: 'GBM SIC', symbol: 'SPY', instrument_type: 'etf', quantity: '3', cost_basis_mxn_cents: 2_587_500, average_cost_mxn_cents: '862500.0000', market: { status: 'valued', ticker: 'SPY', price_date: '2026-12-18', value_mxn_cents: 2_700_000, gain_mxn_cents: 112_500, gain_pct: 4.35, suggested_split_factor: null } },
  ],
  valuation: { value_mxn_cents: 2_700_000, cost_mxn_cents: 2_587_500, gain_mxn_cents: 112_500, gain_pct: 4.35, as_of: '2026-12-18', valued_count: 1, total_count: 1 },
};

/** Endpoint fixtures keyed by the URL suffix; longer keys are matched first. */
const FIXTURES: Record<string, unknown> = {
  '/system/jobs': JOBS,
  '/telegram/status': TELEGRAM,
  '/ai/status': { configured: true, models: [], window_timezone: 'America/Los_Angeles' },
  '/finance/summary': { ...FINANCE_SUMMARY, history: [{ month: '2026-11', income_cents: 5_000_000, spending_cents: 2_200_000 }] },
  '/investments/performance': {
    parts: null,
    performance: {
      since: '2025-01-02',
      put_in_mxn_cents: 100_000,
      value_mxn_cents: 115_000,
      gain_mxn_cents: 15_000,
      annual_return_pct: 7.6,
      excluded_symbols: [],
      benchmarks: [{ ticker: '^GSPC', value_mxn_cents: 120_000, difference_mxn_cents: -5_000, annual_return_pct: 10 }],
    },
    allocation: {
      by_type: [{ key: 'etf', pct: 100, value_mxn_cents: 115_000 }],
      by_currency: [{ key: 'USD', pct: 100, value_mxn_cents: 115_000 }],
      by_symbol: [{ key: 'VT', pct: 100, value_mxn_cents: 115_000 }],
    },
  },
  '/investments/positions': POSITIONS,
  '/investments/plan': {
    plan: { monthly_cents: 500_000, company_limit_pct: '25.00', broker: 'gbm', targets: [{ symbol: 'SPY', instrument_type: 'etf', sleeve: 'indizada', target_pct: '100.00' }] },
    status: {
      amount_cents: 500_000,
      rows: [{ symbol: 'SPY', instrument_type: 'etf', sleeve: 'indizada', target_pct: 100, value_mxn_cents: 2_700_000, current_pct: 100, after_pct: 100, price_mxn: '1200', price_date: '2026-12-18', units: '4', buy_mxn_cents: 480_000 }],
      sleeves: [{ key: 'indizada', target_pct: 100, current_pct: 100 }, { key: 'patrimonial', target_pct: 0, current_pct: 0 }],
      fee_mxn_cents: 1_392, leftover_mxn_cents: 18_608, broker_costs: [{ key: 'gbm', label: 'GBM', cost_mxn_cents: 1_392, missing_symbols: [] }],
      unknown_symbols: [], outside: [], heavy_companies: [], same_index: [],
    },
    brokers: [{ key: 'gbm', label: 'GBM' }],
    disclaimer: 'Informativo.',
  },
  '/dashboard/signals': {
    as_of: NOW,
    data_sufficient: true,
    reason: null,
    promising: [{ ticker: 'MSFT', name: 'Microsoft', asset_class: 'equity', signal: 'BUY', confidence: 0.84, expected_return: null, predicted_at: NOW }],
    discard: [{ ticker: 'INTC', name: 'Intel', asset_class: 'equity', signal: 'SELL', confidence: 0.72, expected_return: null, predicted_at: NOW }],
    crypto: [],
  },
  '/dashboard/crypto': {
    as_of: NOW,
    data_sufficient: true,
    reason: null,
    items: [{ ticker: 'BTC-USD', name: 'Bitcoin', last_close: '92500.50', change_1d_pct: '2.45', change_7d_pct: '-1.10', as_of: NOW, sparkline: ['90000', '91000', '92500.50'] }],
  },
  '/news': {
    as_of: NOW,
    data_sufficient: true,
    reason: null,
    configured: true,
    items: [{ ticker: 'MSFT', headline: 'Resultados trimestrales superan expectativas', source: 'Reuters', url: 'https://example.com/msft', published_at: EARLIER, sentiment_score: 0.8, sentiment_label: 'positive' }],
    sentiment_summary: { window_days: 7, positive: 5, neutral: 2, negative: 1, unscored: 0, total: 8 },
  },
  '/markets/overview': MARKETS_OVERVIEW,
  '/macro/overview': MACRO,
  '/macro/countries': {
    year: 2025,
    editions: ['World Economic Outlook (October 2026)'],
    countries: [{ code: 'MEX', name: 'México', etfs: ['EWW'], gdp_usd_bn: 1835, gdp_per_person_usd: 13759, growth_pct: 0.5, inflation_pct: 3.8, debt_pct_gdp: 61.7, unemployment_pct: null, population_m: 133.4 }],
  },
  '/heatmap': HEATMAP,
  '/assets': [{ id: '1', ticker: 'AAPL', name: 'Apple Inc.', asset_class: 'equity' }],
  '/health': { status: 'degraded', environment: 'test', timestamp: '2026-12-18T12:00:00Z', checks: {} },
  '/risk-profile': {
    source: 'default',
    is_default: true,
    profile: { name: 'default', max_position_size: 0.1, min_confidence_to_trade: 0.6, max_expected_risk: 0.05, stop_loss: 0.02, take_profit: 0.04, allow_short: true },
  },
  '/analysis/AAPL': { ticker: 'AAPL', timestamp: '2026-12-18T12:00:00Z', source: 'prediction', analysis: { signal: 'HOLD', confidence: 0.5 } },
  '/accounts': [{ id: 'a1', name: 'GBM SIC', broker: 'GBM', currency: 'MXN' }],
  '/retentions': { year: 2026, documents: [], reconciliation: [], warnings: [], disclaimer: 'Informativo.' },
  '/worksheet': { year: 2026, disclaimer: 'Informativo.', summary: [{ account_id: 'a1', concept: 'sale_gain', amount_mxn_cents: 217_500, tax_withheld_mxn_cents: 0 }] },
};

function mockApi() {
  const keys = Object.keys(FIXTURES).sort((a, b) => b.length - a.length);
  vi.mocked(axios.get).mockImplementation((url: string) => {
    const path = url.split('?')[0];
    const key = keys.find((candidate) => path.endsWith(candidate));
    // Anything not listed above (price series, transactions, goals...) is an empty list.
    return Promise.resolve({ data: key ? FIXTURES[key] : [] });
  });
}

const PAGES: Array<[string, () => ReactElement, () => Promise<unknown>]> = [
  ['Home', () => <HomePage />, () => screen.findByText('Te queda este mes')],
  ['Mercados', () => <MarketsPage />, () => screen.findByRole('heading', { name: 'AAPL' })],
  ['Panorama', () => <MarketsOverview />, () => screen.findByText('S&P 500')],
  ['Macro', () => <MacroPage />, () => screen.findByText('Inflación anual México (INPC)')],
  ['Mapa de calor', () => <HeatmapDashboard />, () => screen.findByRole('group', { name: /Mapa de calor del mercado/ })],
  ['Mapa de TradingView', () => <HeatmapPage />, () => screen.findByTitle('Mapa de calor: S&P 500')],
  ['Buscador', () => <ScreenerPage />, () => screen.findByTitle('Buscador de acciones: EE. UU.')],
  ['Finanzas', () => <FinanceDashboard />, () => screen.findByRole('tablist')],
  ['Inversiones', () => <InvestmentsDashboard />, () => Promise.all([screen.findAllByText('SPY'), screen.findByText('Dónde está tu dinero'), screen.findByText('Editar plan')])],
  ['Telegram', () => <TelegramPage />, () => screen.findByText('MSFT cambió a BUY')],
];

describe('accessibility (axe)', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
    mockApi();
  });

  it.each(PAGES)('%s has no axe violations', async (_name, page, ready) => {
    const { container } = renderWithQuery(<MemoryRouter>{page()}</MemoryRouter>);
    await ready();
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());

    // `color-contrast` is disabled only because jsdom has no layout/computed colors, so axe
    // cannot evaluate it. Contrast is guarded by design tokens and heatmapColors.test.ts.
    // `iframes` is off because the TradingView frames are another site that jsdom never loads.
    const results = await axe(container, { iframes: false, rules: { 'color-contrast': { enabled: false } } });
    expect(results).toHaveNoViolations();
  });
});
