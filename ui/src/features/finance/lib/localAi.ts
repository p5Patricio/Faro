import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { useFinanceSpace } from '../space.ts';
import type { FinanceCategoryKind } from '../types.ts';

export interface CategorySuggestion {
  merchant: string;
  kind: FinanceCategoryKind;
  count: number;
  /** `null` when the model was not sure. */
  category_id: string | null;
}

export interface SuggestionJob {
  status: 'running' | 'done' | 'canceled' | 'failed';
  done: number;
  total: number;
  error: string | null;
  released: boolean | null;
  suggestions: CategorySuggestion[];
}

export interface SuggestionsState {
  pending: number;
  /** `null` while a task runs. */
  local_ai: { ready: boolean; reasons: string[]; model: string } | null;
  job: SuggestionJob | null;
}

const URL = `${API_BASE_URL}/finance/category-suggestions`;
const POLL_MS = 2000;

/** Category suggestions from the AI that runs on this computer. */
export function useCategorySuggestions(month: string) {
  const { space } = useFinanceSpace();
  const queryClient = useQueryClient();
  const queryKey = ['finance', space, 'category-suggestions', month];
  const params = { space, month };
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const state = useQuery<SuggestionsState>({
    queryKey,
    retry: false,
    queryFn: async ({ signal }) => (await axios.get<SuggestionsState>(URL, { params, signal })).data,
    refetchInterval: (query) => (query.state.data?.job?.status === 'running' ? POLL_MS : false),
  });
  const start = useMutation({ mutationFn: () => axios.post(URL, null, { params }), onSettled: refresh });
  const cancel = useMutation({ mutationFn: () => axios.delete(URL), onSettled: refresh });
  return { state: state.data, start, cancel };
}
