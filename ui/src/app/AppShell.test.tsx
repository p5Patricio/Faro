import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import App from '../App.tsx';
import { STAGGERED_MENU_PANEL_WIDTH } from '../components/reactbits/staggeredMenuConstants.ts';
import { THEME_STORAGE_KEY } from '../lib/theme.ts';
import { renderWithQuery } from '../test/renderWithQuery.tsx';

vi.mock('axios');

vi.mock('gsap', () => {
  const noopTimeline = () => {
    const tl = {
      fromTo: () => tl,
      to: () => tl,
      kill: () => tl,
      play: () => tl,
      eventCallback: (_event: string, cb?: () => void) => {
        cb?.();
        return tl;
      },
    };
    return tl;
  };
  return {
    gsap: {
      context: (fn: () => void) => {
        fn();
        return { revert: () => {} };
      },
      set: () => {},
      to: (_target: unknown, vars?: { onComplete?: () => void }) => {
        vars?.onComplete?.();
        return { kill: () => {} };
      },
      timeline: noopTimeline,
      registerPlugin: () => {},
    },
  };
});

function setStartViewTransition(fn: ((cb: () => void) => { ready: Promise<void> }) | undefined) {
  Object.defineProperty(document, 'startViewTransition', {
    value: fn,
    configurable: true,
    writable: true,
  });
}

function setWideViewport(wide: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    value: () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }),
    configurable: true,
    writable: true,
  });
}

describe('AppShell, routing, and theme', () => {
  const originalStartViewTransitionDescriptor = Object.getOwnPropertyDescriptor(document, 'startViewTransition');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
    setStartViewTransition(undefined);
    window.history.pushState({}, '', '/');

    vi.mocked(axios.get).mockResolvedValue({ data: { items: [] } });
  });

  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
    if (originalStartViewTransitionDescriptor) {
      Object.defineProperty(document, 'startViewTransition', originalStartViewTransitionDescriptor);
    } else {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
    vi.restoreAllMocks();
  });

  it('renders the home dashboard greeting, fluid shell, and SlicedWaves background on "/"', async () => {
    renderWithQuery(<App />);

    expect(await screen.findByRole('heading', { name: '¡Hola, Patricio!', level: 1 }, { timeout: 5000 })).toBeInTheDocument();

    const main = screen.getByRole('main', { name: 'Contenido principal' });
    expect(main).toHaveClass('w-full');
    expect(main).not.toHaveClass('max-w-6xl');

    const bg = screen.getByTestId('sliced-waves-bg');
    expect(bg).toHaveAttribute('aria-hidden', 'true');
    expect(bg).toHaveClass('pointer-events-none', '-z-10');
  });

  it('navigates via StaggeredMenu to "Finanzas", renders the finance view, and updates the URL', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    const menuButton = screen.getByRole('button', { name: 'Abrir menú de navegación' });
    await user.click(menuButton);

    const financeLink = await screen.findByRole('link', { name: 'Finanzas' });
    await user.click(financeLink);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/finanzas');
    });
    expect(await screen.findByRole('tablist', { name: 'Secciones de finanzas' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva transacción' })).toBeInTheDocument();
  });

  it('toggles data-theme and persists faro:theme when startViewTransition is absent', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    expect(document.documentElement.dataset.theme).toBe('dark');

    const themeSwitch = screen.getByRole('switch', { name: 'Cambiar a tema claro' });
    await user.click(themeSwitch);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    const switchBack = screen.getByRole('switch', { name: 'Cambiar a tema oscuro' });
    await user.click(switchBack);

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('invokes startViewTransition and persists faro:theme when toggling the switch', async () => {
    const startViewTransitionMock = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve() };
    });
    setStartViewTransition(startViewTransitionMock);

    const user = userEvent.setup();
    renderWithQuery(<App />);

    const themeSwitch = screen.getByRole('switch', { name: 'Cambiar a tema claro' });
    await user.click(themeSwitch);

    expect(startViewTransitionMock).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('shows WarmTooltip "Abrir menú" when closed and "Cerrar menú" when open on hover', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    const openButton = screen.getByRole('button', { name: 'Abrir menú de navegación' });
    await user.hover(openButton);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Abrir menú');

    await user.click(openButton);
    const closeButton = screen.getByRole('button', { name: 'Cerrar menú de navegación' });
    await user.unhover(closeButton);
    await user.hover(closeButton);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Cerrar menú');
  });

  it('pushes the page aside while the menu is open on a wide screen, with no dimming backdrop', async () => {
    setWideViewport(true);
    const user = userEvent.setup();
    renderWithQuery(<App />);
    const offset = screen.getByTestId('content-offset');
    expect(offset.style.getPropertyValue('--content-offset')).toBe('0px');

    await user.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }));
    await screen.findByRole('navigation', { name: 'Secciones de Faro' });
    expect(offset.style.getPropertyValue('--content-offset')).toBe(STAGGERED_MENU_PANEL_WIDTH);
    expect(document.querySelector('.sm-backdrop')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cerrar menú de navegación' }));
    expect(offset.style.getPropertyValue('--content-offset')).toBe('0px');
  });

  it('keeps covering the page, with a backdrop, on a narrow screen', async () => {
    setWideViewport(false);
    const user = userEvent.setup();
    renderWithQuery(<App />);

    await user.click(screen.getByRole('button', { name: 'Abrir menú de navegación' }));
    await screen.findByRole('navigation', { name: 'Secciones de Faro' });
    expect(screen.getByTestId('content-offset').style.getPropertyValue('--content-offset')).toBe('0px');
    expect(document.querySelector('.sm-backdrop')).not.toBeNull();
  });

  it('redirects unknown routes to "/"', async () => {
    window.history.pushState({}, '', '/ruta-desconocida');
    renderWithQuery(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
    });
    expect(await screen.findByRole('heading', { name: '¡Hola, Patricio!', level: 1 }, { timeout: 5000 })).toBeInTheDocument();
  });
});
