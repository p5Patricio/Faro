import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import type { HeatmapMarket, HeatmapTile } from '../types.ts';

const EMPTY_TILES: HeatmapTile[] = [];

interface ResourceState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * Fetches market heatmap tiles via TanStack Query. Each market has its own
 * cache entry so switching markets never displays the previous market's tiles
 * under the new heading while loading.
 */
export function useHeatmap(market: HeatmapMarket = 'us'): ResourceState<HeatmapTile[]> {
  const query = useQuery<HeatmapTile[]>({
    queryKey: queryKeys.heatmap.market(market),
    queryFn: async ({ signal }) => {
      const response = await axios.get<HeatmapTile[]>(`${API_BASE_URL}/heatmap`, {
        params: { market },
        signal,
      });
      return response.data;
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? EMPTY_TILES,
    loading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error ? apiErrorDetail(query.error, 'No se pudo cargar el mapa de mercado.') : null,
    refetch,
  };
}
