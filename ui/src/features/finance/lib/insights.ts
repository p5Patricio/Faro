import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';

const FINANCE_URL = `${API_BASE_URL}/finance`;

export interface CrisisInput {
  income_drop_pct: number;
  months_without_income: number;
  market_drop_pct: number;
  extra_expense_cents: number;
  investments_cents: number;
}

export interface Drill {
  spending_cents: number;
  timeline: { month: number; cash_cents: number; investments_cents: number }[];
  first_sale_month: number | null;
  sold_cents: number;
  runs_out_month: number | null;
}

interface WorstFall {
  fall_pct: number;
  peak_on: string;
  low_on: string;
  since: string;
}

export interface CrisisResult {
  data_sufficient: boolean;
  reason: string | null;
  note: string;
  worst_falls: Record<string, WorstFall | null>;
  months_used?: number;
  cash_cents?: number;
  income_cents?: number;
  usual?: Drill;
  essentials?: Drill | null;
}

export const runCrisis = async (space: string, input: CrisisInput) =>
  (await axios.post<CrisisResult>(`${FINANCE_URL}/crisis`, input, { params: { space } })).data;

export interface PersonalInflation {
  data_sufficient: boolean;
  inflation_pct: number | null;
  coverage_pct: number | null;
  products_count: number;
  min_products: number;
  different_presentation_count: number;
  without_quantity_count: number;
  from: string;
  middle: string;
  to: string;
  products: {
    description: string;
    issuer: string;
    spent_cents: number;
    old_price_cents: number;
    new_price_cents: number;
    change_pct: number;
  }[];
  official: { date: string; value: number } | null;
  note: string;
}

export const getPersonalInflation = async () => (await axios.get<PersonalInflation>(`${FINANCE_URL}/personal-inflation`)).data;
