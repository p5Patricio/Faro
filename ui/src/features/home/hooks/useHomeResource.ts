import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';

export interface HomeResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * Independent GET resource hook for home dashboard cards.
 * Mirrors the codebase's useState + useEffect + axios pattern with a sequence guard
 * so each card loads and fails completely independently.
 */
export function useHomeResource<T>(
  path: string,
  errorMessage: string,
  params?: Record<string, string | number>,
  enabled: boolean = true,
): HomeResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);
  const paramsKey = JSON.stringify(params ?? null);

  const refetch = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const parsedParams =
        paramsKey === 'null' ? undefined : (JSON.parse(paramsKey) as Record<string, string | number>);
      const url = `${API_BASE_URL}${path}`;
      const response = parsedParams ? await axios.get<T>(url, { params: parsedParams }) : await axios.get<T>(url);
      if (requestId !== latestRequest.current) return;
      setData(response.data);
    } catch (caught) {
      if (requestId !== latestRequest.current) return;
      const detail = axios.isAxiosError(caught)
        ? (caught.response?.data as { detail?: unknown } | undefined)?.detail
        : undefined;
      setError(typeof detail === 'string' && detail.trim() ? detail : errorMessage);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [path, paramsKey, errorMessage]);

  useEffect(() => {
    if (!enabled) return undefined;
    const requests = latestRequest;
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) void refetch();
    });
    return () => {
      disposed = true;
      requests.current += 1;
    };
  }, [refetch, enabled]);

  return { data, loading, error, refetch };
}
