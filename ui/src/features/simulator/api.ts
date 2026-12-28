import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import type { BrokerKey } from '../bot-lab/api.ts';

export const SIMULATOR_URL = `${API_BASE_URL}/simulator`;

export interface SimPortfolio {
  id: string;
  name: string;
  notes: string | null;
  created_at: string;
}

export interface SimTrade {
  id: string;
  ticker: string;
  side: 'buy' | 'sell';
  trade_date: string;
  quantity: string;
  fee_cents: number;
}

export interface SimPoint {
  date: string;
  value_cents: number;
  invested_cents: number;
  dividends_cents: number;
  '^GSPC': number;
  '^MXX': number;
}

export interface SimDetail {
  portfolio: SimPortfolio;
  trades: SimTrade[];
  positions: { ticker: string; quantity: string; value_cents: number }[];
  series: SimPoint[];
  summary: {
    as_of: string;
    value_cents: number;
    invested_cents: number;
    gain_cents: number;
    gain_pct: number | null;
    dividends_cents: number;
    benchmarks: { '^GSPC': number; '^MXX': number };
  } | null;
  disclaimer: string;
}

export interface NewTrade {
  ticker: string;
  side: 'buy' | 'sell';
  trade_date: string;
  quantity: string;
  fee_cents: number;
}

export const listPortfolios = async () => (await axios.get<SimPortfolio[]>(`${SIMULATOR_URL}/portfolios`)).data;
export const getPortfolio = async (id: string) =>
  (await axios.get<SimDetail>(`${SIMULATOR_URL}/portfolios/${id}`)).data;
export const createPortfolio = async (name: string) =>
  (await axios.post<SimPortfolio>(`${SIMULATOR_URL}/portfolios`, { name })).data;
export const deletePortfolio = async (id: string) => axios.delete(`${SIMULATOR_URL}/portfolios/${id}`);
export const addTrade = async (id: string, trade: NewTrade) =>
  (await axios.post<SimTrade>(`${SIMULATOR_URL}/portfolios/${id}/trades`, trade)).data;
export const deleteTrade = async (id: string, tradeId: string) =>
  axios.delete(`${SIMULATOR_URL}/portfolios/${id}/trades/${tradeId}`);

export interface SimProjection {
  years: number;
  note: string;
  data_sufficient: boolean;
  reason?: string;
  as_of?: string;
  value_cents?: number;
  history_from?: string;
  history_days?: number;
  points?: { month: number; p10: number; p50: number; p90: number }[];
}

export const getProjection = async (id: string, years: number) =>
  (await axios.get<SimProjection>(`${SIMULATOR_URL}/portfolios/${id}/projection`, { params: { years } })).data;

export type MetricKey = 'pe' | 'pb' | 'debt_to_equity' | 'roe';

export interface SimValuation {
  items: (
    | { ticker: string; available: false; reason: string; dividend_yield: number | null }
    | {
        ticker: string;
        available: true;
        price: string;
        price_date: string;
        fiscal_year_end: string | null;
        metrics: Record<MetricKey, number | null>;
        dividend_yield: number | null;
      }
  )[];
  medians: Record<MetricKey | 'dividend_yield', number | null>;
  note: string;
  dividend_note: string;
}

export type DosingScenario = 'lump' | 'income';

export interface DosingInput {
  ticker: string;
  scenario: DosingScenario;
  amount_cents: number;
  months: number;
  cash_yield_pct: string;
  broker: BrokerKey;
}

export interface DosingOption {
  wins: number;
  margin_cents: number | null;
  final_cents: number;
  worst_fall_pct: number;
  worst_fall_start: string;
}

export interface DosingResult {
  ticker: string;
  scenario: DosingScenario;
  months: number;
  from: string;
  to: string;
  starts: number;
  separate_periods: number;
  contributed_cents: number;
  now: DosingOption;
  wait: DosingOption;
  ties: number;
  difference_cents: number;
  difference_pct: number;
  note: string;
}

export const compareDosing = async (input: DosingInput) =>
  (await axios.post<DosingResult>(`${SIMULATOR_URL}/dosing`, input)).data;

export const getValuation = async (id: string) =>
  (await axios.get<SimValuation>(`${SIMULATOR_URL}/portfolios/${id}/valuation`)).data;
