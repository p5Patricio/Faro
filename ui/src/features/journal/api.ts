import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';

export const JOURNAL_URL = `${API_BASE_URL}/journal/decisions`;

export type DecisionAction = 'buy' | 'sell' | 'hold' | 'avoid';

export interface DecisionInput {
  ticker: string;
  action: DecisionAction;
  thesis: string;
  change_my_mind: string;
  confidence_pct: number;
}

export interface DecisionReview {
  days: number;
  due_on: string;
  status: 'pending' | 'scored' | 'no_price';
  asset_pct: number | null;
  index_pct: number | null;
  right: boolean | null;
  model_right: boolean | null;
}

export interface Decision extends DecisionInput {
  id: string;
  decided_on: string;
  can_delete: boolean;
  benchmark: string;
  model_signal: string | null;
  reviews: DecisionReview[];
}

export interface HorizonScore {
  days: number;
  scored: number;
  enough: boolean;
  hit_pct: number | null;
  confidence_pct: number | null;
  versus_model: { decisions: number; user_hits: number; model_hits: number };
}

export interface Journal {
  decisions: Decision[];
  scoreboard: HorizonScore[];
  min_decisions: number;
  disclaimer: string;
}

export const getJournal = async () => (await axios.get<Journal>(JOURNAL_URL)).data;
export const addDecision = async (input: DecisionInput) => (await axios.post<Decision>(JOURNAL_URL, input)).data;
export const deleteDecision = async (id: string) => {
  await axios.delete(`${JOURNAL_URL}/${id}`);
};
