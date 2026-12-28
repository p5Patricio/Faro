import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';

export interface EtfFund {
  ticker: string;
  name: string;
  category: string;
  index: string;
  holds: 'acciones' | 'bonos' | 'metal' | 'futuros';
  expense_pct: string;
  fee_note?: string;
  source: string;
  domicile: 'US' | 'MX';
  /** Days with trades in Mexico inside `mx_window`; null for funds that only list there. */
  mx_days: number | null;
}

export interface EtfGuide {
  verified_on: string;
  mx_window: { from: string; to: string; trading_days: number; source: string };
  categories: { key: string; label: string }[];
  funds: EtfFund[];
  estate_tax: { threshold_usd: number; checked_on: string; source: string };
}

export const getEtfGuide = async () => (await axios.get<EtfGuide>(`${API_BASE_URL}/etf-guide`)).data;
