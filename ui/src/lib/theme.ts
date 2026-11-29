import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'light' | 'dark';

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

export type ThemeTransitionSource = ThemeTransitionOrigin | HTMLElement | null | undefined;

interface ViewTransitionLike {
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
}

type StartViewTransitionFn = (updateCallback: () => void | Promise<void>) => ViewTransitionLike;

export const THEME_STORAGE_KEY = 'faro:theme';
export const THEME_TRANSITION_DURATION_MS = 550;

const listeners = new Set<(theme: Theme) => void>();

export function readStoredTheme(): Theme | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function writeStoredTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage unavailable */
  }
}

export function getSystemTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  }
  return 'dark';
}

export function resolveInitialTheme(): Theme {
  return readStoredTheme() ?? getSystemTheme();
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Reactively subscribes to `(prefers-reduced-motion: reduce)`. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    onChange();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

function notifyTheme(theme: Theme): void {
  listeners.forEach((listener) => listener(theme));
}

function resolveOriginCoords(origin?: ThemeTransitionSource): ThemeTransitionOrigin {
  if (origin && typeof HTMLElement !== 'undefined' && origin instanceof HTMLElement) {
    const rect = origin.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }
  if (origin && typeof origin === 'object' && 'x' in origin && 'y' in origin) {
    return { x: origin.x, y: origin.y };
  }
  if (typeof window !== 'undefined') {
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }
  return { x: 0, y: 0 };
}

function commitThemeImmediate(next: Theme): void {
  applyTheme(next);
  writeStoredTheme(next);
  notifyTheme(next);
}

/**
 * Applies and persists `next`, expanding a circular View Transition reveal from
 * `origin` when the browser supports `document.startViewTransition` and reduced
 * motion is not requested. Falls back to an instant switch otherwise.
 */
export function transitionTheme(next: Theme, origin?: ThemeTransitionSource): void {
  if (typeof document === 'undefined') {
    commitThemeImmediate(next);
    return;
  }

  const startViewTransition = (
    document as Document & { startViewTransition?: StartViewTransitionFn }
  ).startViewTransition;

  const currentAttr = document.documentElement.dataset.theme;
  if (
    typeof startViewTransition !== 'function' ||
    prefersReducedMotion() ||
    currentAttr === next
  ) {
    commitThemeImmediate(next);
    return;
  }

  const { x, y } = resolveOriginCoords(origin);
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
  const endRadius = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y));

  const transition = startViewTransition.call(document, () => {
    applyTheme(next);
    writeStoredTheme(next);
    flushSync(() => {
      notifyTheme(next);
    });
  });

  if (transition?.ready && typeof transition.ready.then === 'function') {
    transition.ready
      .then(() => {
        if (typeof document.documentElement.animate !== 'function') return;
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: THEME_TRANSITION_DURATION_MS,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {
        /* transition aborted or skipped */
      });
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(resolveInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    listeners.add(setThemeState);
    return () => {
      listeners.delete(setThemeState);
    };
  }, []);

  const setTheme = useCallback((next: Theme, origin?: ThemeTransitionSource) => {
    transitionTheme(next, origin);
  }, []);

  const toggleTheme = useCallback(
    (origin?: ThemeTransitionSource) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark';
      setTheme(next, origin);
    },
    [theme, setTheme],
  );

  return { theme, setTheme, toggleTheme };
}

function readCurrentThemeAttr(): Theme {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return resolveInitialTheme();
}

/** Subscribes to `data-theme` on `<html>` (handles both `useTheme()` and direct DOM mutations). */
export function useDocumentTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(readCurrentThemeAttr);

  useEffect(() => {
    const sync = () => setTheme(readCurrentThemeAttr());
    sync();
    listeners.add(setTheme);
    if (typeof MutationObserver === 'undefined') {
      return () => {
        listeners.delete(setTheme);
      };
    }
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => {
      listeners.delete(setTheme);
      observer.disconnect();
    };
  }, []);

  return theme;
}

export function readCssColor(token: string, fallback: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || fallback;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}
