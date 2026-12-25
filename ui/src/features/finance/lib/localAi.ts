import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { useLocalAiTask, type LocalAiJob } from '../../../lib/localAiTask.ts';
import { useFinanceSpace } from '../space.ts';
import type { FinanceCategoryKind } from '../types.ts';

export interface CategorySuggestion {
  merchant: string;
  kind: FinanceCategoryKind;
  count: number;
  /** `null` when the model was not sure. */
  category_id: string | null;
}

interface SuggestionJob extends LocalAiJob {
  suggestions: CategorySuggestion[];
}

/** Category suggestions from the AI that runs on this computer. */
export function useCategorySuggestions(month: string) {
  const { space } = useFinanceSpace();
  return useLocalAiTask<SuggestionJob>(
    `${API_BASE_URL}/finance/category-suggestions`,
    ['finance', space, 'category-suggestions', month],
    { space, month },
  );
}
