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

export interface TaxCalendar {
  today: string;
  events: { date: string; title: string; kind: 'fiscal' | 'macro'; status: string; source_url: string; days_left: number }[];
  note: string;
}

export const getTaxCalendar = async () => (await axios.get<TaxCalendar>(`${FINANCE_URL}/tax-calendar`)).data;

export interface Deductions {
  year: number;
  used_cents: number;
  remaining_cents: number | null;
  cash_excluded_cents: number;
  other_currency_count: number;
  by_use: { uso_cfdi: string; label: string; total_cents: number; outside_cap_reason: string | null }[];
  cap: { cap_cents: number; limited_by: 'ingresos' | 'uma' } | null;
  reason: string | null;
  sources: { key: string; status: string; source_url: string; consulted: string; note: string }[];
  note: string;
}

export const postDeductions = async (input: { year: number; total_income_cents: number }) =>
  (await axios.post<Deductions>(`${FINANCE_URL}/deductions`, input)).data;

export interface Discrepancy {
  year: number;
  recorded_income_cents: number;
  recorded_expense_cents: number;
  unconverted_transactions: number;
  net_invested_cents: number | null;
  outflows_cents: number;
  declared_income_cents: number;
  difference_cents: number;
  outflows_exceed_income: boolean;
  note: string;
  source_url: string;
}

export const postDiscrepancy = async (
  space: string,
  input: { year: number; declared_income_cents: number; include_investments: boolean },
) => (await axios.post<Discrepancy>(`${FINANCE_URL}/fiscal-discrepancy`, input, { params: { space } })).data;
