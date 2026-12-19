import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import type { MacroOverviewResponse } from './types.ts';

interface MacroOverviewState {
  data: MacroOverviewResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * Fetches macro indicators via TanStack Query with abort-on-unmount, caching,
 * and request deduplication.
 */
export function useMacroOverview(): MacroOverviewState {
  const query = useQuery<MacroOverviewResponse>({
    queryKey: queryKeys.macro.overview(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<MacroOverviewResponse>(`${API_BASE_URL}/macro/overview`, { signal });
      return response.data;
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? null,
    loading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error ? apiErrorDetail(query.error, 'No se pudieron cargar los datos macroeconómicos.') : null,
    refetch,
  };
}
