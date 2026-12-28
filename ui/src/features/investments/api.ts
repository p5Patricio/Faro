import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { formatCents } from '../finance/lib/format.ts';

export const INVESTMENTS_URL = `${API_BASE_URL}/investments`;

export type OperationKind =
  | 'buy'
  | 'sell'
  | 'split'
  | 'dividend'
  | 'fibra_distribution'
  | 'capital_return'
  | 'interest'
  | 'fee';

export type InstrumentType = 'accion_mx' | 'accion_sic' | 'etf' | 'fibra' | 'fondo' | 'deuda' | 'cripto' | 'otro';

export interface InvestmentAccount {
  id: string;
  name: string;
  broker: string | null;
  currency: string;
}

/** Quantities, prices and FX rates are decimal strings: never parsed into floats for money. */
export interface InvestmentOperation {
  client_id: string;
  account_id: string;
  trade_date: string;
  kind: OperationKind;
  symbol: string;
  instrument_type: InstrumentType;
  quantity: string | null;
  price?: string | null;
  amount_cents: number;
  fee_cents: number;
  tax_withheld_cents: number;
  currency: string;
  fx_rate_to_mxn: string | null;
  fx_rate_date: string | null;
  fx_source?: 'manual' | 'banxico_fix' | 'broker' | null;
  notes?: string | null;
}

export interface Position {
  account_id: string;
  account_name: string | null;
  symbol: string;
  instrument_type: InstrumentType;
  quantity: string;
  cost_basis_mxn_cents: number;
  average_cost_mxn_cents: string | null;
  market?: PositionMarket;
}

/** Only `valued` positions carry a value; the others say why they do not. */
export type PositionMarketStatus = 'valued' | 'no_price' | 'split_pending' | 'price_mismatch';

export interface PositionMarket {
  status: PositionMarketStatus;
  ticker: string | null;
  price_date: string | null;
  value_mxn_cents: number | null;
  gain_mxn_cents: number | null;
  gain_pct: number | null;
  suggested_split_factor: string | null;
}

/** Totals of the valued positions only: `cost_mxn_cents` excludes the rest. */
export interface Valuation {
  value_mxn_cents: number | null;
  cost_mxn_cents: number;
  gain_mxn_cents: number | null;
  gain_pct: number | null;
  as_of: string | null;
  valued_count: number;
  total_count: number;
}

export interface WorksheetSummaryRow {
  account_id: string;
  concept: string;
  amount_mxn_cents: number;
  tax_withheld_mxn_cents: number;
}

export interface Worksheet {
  year: number;
  summary: WorksheetSummaryRow[];
  disclaimer: string;
}

export const KIND_LABELS: Record<OperationKind, string> = {
  buy: 'Compra',
  sell: 'Venta',
  split: 'Split',
  dividend: 'Dividendo',
  fibra_distribution: 'Distribución FIBRA (resultado fiscal)',
  capital_return: 'Reembolso de capital',
  interest: 'Interés',
  fee: 'Comisión',
};

export const CONCEPT_LABELS: Record<string, string> = { ...KIND_LABELS, sale_gain: 'Ganancia o pérdida en ventas' };

export const INSTRUMENT_LABELS: Record<InstrumentType, string> = {
  accion_mx: 'Acción BMV/BIVA',
  accion_sic: 'Acción SIC',
  etf: 'ETF',
  fibra: 'FIBRA',
  fondo: 'Fondo de inversión',
  deuda: 'Deuda (CETES, bonos)',
  cripto: 'Cripto',
  otro: 'Otro',
};

/**
 * "1,234.5" / "1234.56" -> 123456 cents, by string arithmetic so a binary
 * float never touches the amount. Returns null for anything that is not a
 * non-negative amount with at most two decimals.
 */
export function decimalToCents(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * A quantity as the API sends it ("69.0000000000") without trailing zeros ("69",
 * "0.125"), grouping thousands. String-based, so no digit is lost to a float.
 */
export function formatQuantity(text: string): string {
  const [whole, fraction = ''] = text.split('.');
  const digits = fraction.replace(/0+$/, '');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return digits ? `${grouped}.${digits}` : grouped;
}

/** "+$890.00 (+25.4%)": the sign carries the meaning, so color is never the only cue. */
export function formatGain(cents: number, pct: number | null): string {
  const sign = cents > 0 ? '+' : cents < 0 ? '−' : '';
  const amount = `${sign}${formatCents(Math.abs(cents))}`;
  return pct === null ? amount : `${amount} (${sign}${Math.abs(pct).toFixed(1)}%)`;
}

export function gainTone(cents: number): string {
  return cents > 0 ? 'text-status-good' : cents < 0 ? 'text-status-critical' : 'text-ink-secondary';
}

/** The API's `detail` when it sent one (e.g. the missing-migration 503), else `fallback`. */
export function errorDetail(error: unknown, fallback: string): string {
  return apiErrorDetail(error, fallback);
}

interface PositionsResponse {
  positions: Position[];
  valuation?: Valuation | null;
  disclaimer: string;
}

export const getPositions = async (signal?: AbortSignal) =>
  (await axios.get<PositionsResponse>(`${INVESTMENTS_URL}/positions`, { signal })).data;

export async function fetchInvestments(year: number, signal?: AbortSignal) {
  const [accounts, positions, operations, worksheet] = await Promise.all([
    axios.get<InvestmentAccount[]>(`${INVESTMENTS_URL}/accounts`, { signal }),
    getPositions(signal),
    axios.get<InvestmentOperation[]>(`${INVESTMENTS_URL}/transactions`, { signal }),
    axios.get<Worksheet>(`${INVESTMENTS_URL}/worksheet`, { params: { year }, signal }),
  ]);
  return {
    accounts: accounts.data,
    positions: positions.positions,
    valuation: positions.valuation ?? null,
    disclaimer: positions.disclaimer,
    operations: operations.data,
    worksheet: worksheet.data,
  };
}

export async function putAccount(payload: { name: string; broker?: string }): Promise<InvestmentAccount> {
  return (await axios.put<InvestmentAccount>(`${INVESTMENTS_URL}/accounts`, payload)).data;
}

export async function putOperation(payload: InvestmentOperation): Promise<InvestmentOperation> {
  return (await axios.put<InvestmentOperation>(`${INVESTMENTS_URL}/transactions`, payload)).data;
}

export type ReconciliationConcept = 'interest' | 'interest_withheld' | 'dividends' | 'sale';
export type ReconciliationStatus = 'coincide' | 'difiere' | 'sin_libro' | 'sin_constancia';

export interface ReconciliationRow {
  concept: ReconciliationConcept;
  constancia_cents: number;
  ledger_cents: number;
  difference_cents: number;
  status: ReconciliationStatus;
  constancia_real_cents?: number;
  constancia_loss_cents?: number;
  constancia_accumulable_cents?: number;
}

export interface RetentionDocument {
  uuid: string;
  year: number;
  month_start: number;
  month_end: number;
  concept: string;
  emitter_rfc: string | null;
  receiver_is_generic: boolean;
  operation_cents: number;
  withheld_cents: number;
}

export interface RetentionsYear {
  year: number;
  documents: RetentionDocument[];
  reconciliation: ReconciliationRow[];
  warnings: string[];
  disclaimer: string;
}

export const RETENTIONS_URL = `${INVESTMENTS_URL}/retentions`;

export async function fetchRetentions(year: number, signal?: AbortSignal): Promise<RetentionsYear> {
  return (await axios.get<RetentionsYear>(RETENTIONS_URL, { params: { year }, signal })).data;
}

/** Uploads one constancia; a rejected file throws an `Error` carrying the API's Spanish detail. */
export async function putRetention(xml: string): Promise<{ created: boolean }> {
  try {
    return (await axios.put<{ created: boolean }>(RETENTIONS_URL, { xml })).data;
  } catch (caught) {
    throw new Error(errorDetail(caught, 'No se pudo importar la constancia.'), { cause: caught });
  }
}

export interface Performance {
  since: string | null;
  put_in_mxn_cents: number;
  value_mxn_cents: number | null;
  gain_mxn_cents: number | null;
  annual_return_pct: number | null;
  benchmarks: {
    ticker: string;
    value_mxn_cents: number | null;
    difference_mxn_cents: number | null;
    annual_return_pct: number | null;
  }[];
  excluded_symbols: string[];
}

export interface Share {
  key: string;
  value_mxn_cents: number;
  pct: number;
}

export interface PerformanceResponse {
  performance: Performance;
  /** Null without a saved plan; "fuera" is what the plan does not mention. */
  parts: (Performance & { key: 'indizada' | 'patrimonial' | 'fuera' })[] | null;
  allocation: { by_type: Share[]; by_currency: Share[]; by_symbol: Share[] };
}

export const getPerformance = async (signal?: AbortSignal) =>
  (await axios.get<PerformanceResponse>(`${INVESTMENTS_URL}/performance`, { signal })).data;

export const putManualPrice = async (input: { symbol: string; price_date: string; price_mxn: string }) =>
  (await axios.put(`${INVESTMENTS_URL}/manual-prices`, input)).data;

/** Percentages travel as decimal strings, like every other rate. */
export interface CompoundInput {
  initial_cents: number;
  monthly_cents: number;
  years: number;
  return_pct: string;
  fee_pct: string;
  inflation_pct: string;
  compare_fee_pct: string | null;
}

export interface Growth {
  contributed_cents: number;
  real_contributed_cents: number;
  value_cents: number;
  real_value_cents: number;
  fee_cost_cents: number;
  timeline: { year: number; contributed_cents: number; value_cents: number; real_value_cents: number }[];
}

export interface CompoundResult {
  result: Growth;
  compared: Growth | null;
  note: string;
}

export const runCompound = async (input: CompoundInput) =>
  (await axios.post<CompoundResult>(`${API_BASE_URL}/finance/compound`, input)).data;

export type Sleeve = 'indizada' | 'patrimonial';

export interface PlanTarget {
  symbol: string;
  instrument_type: InstrumentType;
  sleeve: Sleeve;
  target_pct: string;
}

export interface InvestmentPlan {
  monthly_cents: number;
  company_limit_pct: string | null;
  broker: string;
  targets: PlanTarget[];
}

export interface PlanRow extends Omit<PlanTarget, 'target_pct'> {
  target_pct: number;
  value_mxn_cents: number | null;
  current_pct: number | null;
  after_pct: number | null;
  price_mxn: string | null;
  price_date: string | null;
  /** Null without a price: only the amount is known. */
  units: string | null;
  buy_mxn_cents: number | null;
}

export interface PlanStatus {
  amount_cents: number;
  rows: PlanRow[];
  sleeves: { key: Sleeve; target_pct: number; current_pct: number | null }[];
  fee_mxn_cents: number;
  leftover_mxn_cents: number | null;
  broker_costs: { key: string; label: string; cost_mxn_cents: number; missing_symbols: string[] }[];
  /** Holdings of the plan without a reliable value: nothing is split until they have one. */
  unknown_symbols: string[];
  outside: { symbol: string; value_mxn_cents: number | null }[];
  heavy_companies: { symbol: string; pct: number }[];
  same_index: { index: string; symbols: string[] }[];
}

export interface PlanResponse {
  plan: InvestmentPlan | null;
  status: PlanStatus | null;
  brokers: { key: string; label: string }[];
  disclaimer: string;
}

export const getPlan = async (amountCents: number | null, signal?: AbortSignal) =>
  (await axios.get<PlanResponse>(`${INVESTMENTS_URL}/plan`, { params: amountCents === null ? {} : { amount_cents: amountCents }, signal })).data;

export const putPlan = async (plan: InvestmentPlan) => (await axios.put(`${INVESTMENTS_URL}/plan`, plan)).data;
