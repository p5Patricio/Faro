import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';

export interface HomeResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

function resolveHomeQueryKey(path: string, params?: Record<string, string | number>) {
  switch (path) {
    case '/system/jobs':
      return queryKeys.system.jobs();
    case '/finance/summary':
      return params?.month !== undefined
        ? queryKeys.finance.summary(String(params.space ?? 'personal'), String(params.month))
        : queryKeys.homeResource(path, params);
    case '/investments/positions':
      return queryKeys.investments.positions();
    case '/dashboard/signals':
      return queryKeys.dashboard.signals(Number(params?.limit ?? 5));
    case '/dashboard/crypto':
      return queryKeys.dashboard.crypto();
    case '/news':
      return queryKeys.dashboard.news(Number(params?.limit ?? 8));
    case '/markets/overview':
      return queryKeys.markets.overview();
    case '/ai/status':
      return queryKeys.ai.status();
    case '/telegram/status':
      return queryKeys.telegram.status();
    default:
      return queryKeys.homeResource(path, params);
  }
}

/**
 * Independent GET resource hook for home dashboard cards backed by TanStack
 * Query so each card caches, deduplicates, aborts on unmount, and fails
 * independently.
 */
export function useHomeResource<T>(
  path: string,
  errorMessage: string,
  params?: Record<string, string | number>,
  enabled: boolean = true,
): HomeResourceState<T> {
  const paramsKey = JSON.stringify(params ?? null);
  const stableParams = useMemo(
    () => (paramsKey === 'null' ? undefined : (JSON.parse(paramsKey) as Record<string, string | number>)),
    [paramsKey],
  );
  const queryKey = useMemo(() => resolveHomeQueryKey(path, stableParams), [path, stableParams]);

  const query = useQuery<T>({
    queryKey,
    enabled,
    queryFn: async ({ signal }) => {
      const url = `${API_BASE_URL}${path}`;
      const response = stableParams
        ? await axios.get<T>(url, { params: stableParams, signal })
        : await axios.get<T>(url, { signal });
      return response.data;
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const loading = enabled && (query.isLoading || (query.isFetching && query.data === undefined));
  const error = query.error ? apiErrorDetail(query.error, errorMessage) : null;

  return {
    data: query.data ?? null,
    loading,
    error,
    refetch,
  };
}
