import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  THEME_STORAGE_KEY,
  THEME_TRANSITION_DURATION_MS,
  applyTheme,
  transitionTheme,
} from './theme.ts';

function setStartViewTransition(fn: ((cb: () => void) => { ready: Promise<void> }) | undefined) {
  Object.defineProperty(document, 'startViewTransition', {
    value: fn,
    configurable: true,
    writable: true,
  });
}

describe('theme transition and persistence', () => {
  const originalMatchMedia = window.matchMedia;
  const originalAnimate = document.documentElement.animate;
  const originalStartViewTransitionDescriptor = Object.getOwnPropertyDescriptor(document, 'startViewTransition');

  beforeEach(() => {
    window.localStorage.clear();
    applyTheme('dark');
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    document.documentElement.animate = originalAnimate;
    if (originalStartViewTransitionDescriptor) {
      Object.defineProperty(document, 'startViewTransition', originalStartViewTransitionDescriptor);
    } else {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
    vi.restoreAllMocks();
  });

  it('uses startViewTransition and animates a circular clipPath from origin when supported', async () => {
    const animateMock = vi.fn();
    document.documentElement.animate = animateMock;

    const startViewTransitionMock = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve() };
    });
    setStartViewTransition(startViewTransitionMock);

    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;

    transitionTheme('light', { x: 900, y: 40 });

    expect(startViewTransitionMock).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    await Promise.resolve();

    const expectedRadius = Math.hypot(900, 760);
    expect(animateMock).toHaveBeenCalledWith(
      {
        clipPath: [
          'circle(0px at 900px 40px)',
          `circle(${expectedRadius}px at 900px 40px)`,
        ],
      },
      expect.objectContaining({
        duration: THEME_TRANSITION_DURATION_MS,
        pseudoElement: '::view-transition-new(root)',
      }),
    );
  });

  it('switches immediately and persists when startViewTransition is unavailable', () => {
    setStartViewTransition(undefined);

    transitionTheme('light', { x: 100, y: 100 });

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('skips startViewTransition when prefers-reduced-motion is enabled', () => {
    const startViewTransitionMock = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve() };
    });
    setStartViewTransition(startViewTransitionMock);
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;

    transitionTheme('light', { x: 100, y: 100 });

    expect(startViewTransitionMock).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });
});
