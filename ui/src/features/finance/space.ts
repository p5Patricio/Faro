import { useCallback, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { queryKeys } from '../../lib/queryKeys.ts';

export const DEFAULT_SPACE = 'personal';
export const SPACE_STORAGE_KEY = 'faro.financeSpace';

export interface FinanceSpace {
  slug: string;
  name: string;
}

const listeners = new Set<() => void>();

function readStored(): string {
  try {
    return window.localStorage.getItem(SPACE_STORAGE_KEY) || DEFAULT_SPACE;
  } catch {
    return DEFAULT_SPACE;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function writeStored(slug: string) {
  try {
    window.localStorage.setItem(SPACE_STORAGE_KEY, slug);
  } catch {
    // Storage may be unavailable; the choice then lasts until reload only.
  }
  listeners.forEach((listener) => listener());
}

/**
 * Selected finance space, shared app-wide and persisted in localStorage.
 * A stored slug missing from the API list (or a failing list) falls back to
 * `personal`, so nobody lands in a space that does not exist.
 */
export function useFinanceSpace() {
  const stored = useSyncExternalStore(subscribe, readStored, () => DEFAULT_SPACE);
  const query = useQuery<FinanceSpace[]>({
    queryKey: queryKeys.finance.spaces(),
    queryFn: async ({ signal }) => (await axios.get<FinanceSpace[]>(`${API_BASE_URL}/finance/spaces`, { signal })).data,
  });
  const spaces = Array.isArray(query.data) ? query.data : [];
  const known = spaces.some((item) => item.slug === stored);
  const space = query.isError || (query.isSuccess && !known) ? DEFAULT_SPACE : stored;
  const setSpace = useCallback((slug: string) => writeStored(slug), []);
  const name = spaces.find((item) => item.slug === space)?.name ?? null;
  return { space, name, spaces, selectable: query.isSuccess && spaces.length > 1, setSpace };
}
