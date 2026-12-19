import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import type { MarketsOverviewResponse } from './types.ts';

interface MarketsOverviewState {
  data: MarketsOverviewResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * Fetches the market overview snapshot via TanStack Query with abort-on-unmount,
 * caching, and request deduplication.
 */
export function useMarketsOverview(): MarketsOverviewState {
  const query = useQuery<MarketsOverviewResponse>({
    queryKey: queryKeys.markets.overview(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<MarketsOverviewResponse>(`${API_BASE_URL}/markets/overview`, { signal });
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
    error: query.error ? apiErrorDetail(query.error, 'No se pudo cargar el panorama de mercados.') : null,
    refetch,
  };
}
