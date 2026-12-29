import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';

export const BOT_LAB_URL = `${API_BASE_URL}/bot-lab`;

export type BrokerKey = 'gbm' | 'ibkr' | 'alpaca' | 'bitso';
export const BROKERS: Record<BrokerKey, string> = { gbm: 'GBM', ibkr: 'Interactive Brokers', alpaca: 'Alpaca', bitso: 'Bitso (cripto)' };
export type Strategy = 'trend' | 'momentum' | 'rebalance' | 'model';
export type Market = 'us' | 'mx';

export interface BrokerCost {
  broker: BrokerKey;
  label: string;
  has_api: boolean;
  fees: string;
  residents: string;
  sources: string[];
  yearly_cents: number;
  pct: number;
}

export interface CostComparison {
  items: BrokerCost[];
  fx: string;
  fx_date: string;
  verified_on: string;
  note: string;
}

export interface RunRequest {
  tickers: string[];
  strategy: Strategy;
  broker: BrokerKey;
  capital_cents: number;
  start: string;
  frequency: 'weekly' | 'monthly';
}

export interface RunMetrics {
  final_cents: number;
  return_pct: number;
  yearly_return_pct: number | null;
  max_drawdown_pct: number;
  trades: number;
  costs_cents: number;
  costs_pct: number;
}

export interface EquityPoint {
  date: string;
  bot_cents: number;
  hold_cents: number;
}

export interface RunResult {
  from: string;
  to: string;
  bot: RunMetrics;
  hold: RunMetrics;
  halves: { from: string; to: string; bot_pct: number; hold_pct: number; won: boolean }[];
  brokers: { broker: BrokerKey; label: string; final_cents: number; return_pct: number; costs_cents: number }[];
  verdict: 'consistent' | 'mixed' | 'lost';
  series: EquityPoint[];
  recent_trades: { date: string; ticker: string; side: 'buy' | 'sell'; amount_cents: number; cost_cents: number }[];
  disclaimer: string;
}

export const getCosts = async (amountCents: number, purchases: number, market: Market) =>
  (await axios.get<CostComparison>(`${BOT_LAB_URL}/costs`, { params: { amount_cents: amountCents, purchases, market } })).data;
export const runBot = async (request: RunRequest) => (await axios.post<RunResult>(`${BOT_LAB_URL}/run`, request)).data;
