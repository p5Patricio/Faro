import { useMediaQuery } from './useMediaQuery.ts';

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Imperative check for `(prefers-reduced-motion: reduce)`. Returns `false` where `matchMedia` is unavailable. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return Boolean(window.matchMedia(REDUCED_MOTION_QUERY)?.matches);
}

/** Reactively subscribes to `(prefers-reduced-motion: reduce)`. */
export function useReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}
