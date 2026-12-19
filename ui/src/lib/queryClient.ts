import { QueryClient } from '@tanstack/react-query';
import axios from 'axios';

export const DEFAULT_STALE_TIME_MS = 60_000;
export const DEFAULT_GC_TIME_MS = 5 * 60_000;

function extractHttpStatus(error: unknown): number | undefined {
  if (axios.isAxiosError(error)) {
    return error.response?.status;
  }
  if (typeof error === 'object' && error !== null && 'isAxiosError' in error && error.isAxiosError === true) {
    const response = (error as { response?: { status?: unknown } }).response;
    return typeof response?.status === 'number' ? response.status : undefined;
  }
  return undefined;
}

/**
 * Retries transient failures once, and never retries client 4xx responses.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const status = extractHttpStatus(error);
  if (status !== undefined && status >= 400 && status < 500) {
    return false;
  }
  return failureCount < 1;
}

/**
 * Builds a QueryClient configured with Faro's defaults: 60s stale window,
 * 5-minute garbage collection, refetch on window focus, and one retry
 * excluding 4xx errors.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_TIME_MS,
        gcTime: DEFAULT_GC_TIME_MS,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createQueryClient();
