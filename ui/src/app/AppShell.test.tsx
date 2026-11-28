import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import App from '../App.tsx';
import { THEME_STORAGE_KEY } from '../lib/theme.ts';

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

describe('AppShell, routing, and theme', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
    window.history.pushState({}, '', '/');

    vi.mocked(axios.get).mockResolvedValue({ data: { items: [] } });
  });

  it('renders the Inicio placeholder page on "/"', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Inicio', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('El resumen general llega en la siguiente etapa.')).toBeInTheDocument();
  });

  it('navigates via StaggeredMenu to "Finanzas", renders the finance view, and updates the URL', async () => {
    const user = userEvent.setup();
    render(<App />);

    const menuButton = screen.getByRole('button', { name: 'Abrir menú de navegación' });
    await user.click(menuButton);

    const financeLink = screen.getByRole('link', { name: 'Finanzas' });
    await user.click(financeLink);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/finanzas');
    });
    expect(screen.getByRole('tablist', { name: 'Secciones de finanzas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva transacción' })).toBeInTheDocument();
  });

  it('toggles data-theme and persists faro:theme when clicking the theme switch', async () => {
    const user = userEvent.setup();
    render(<App />);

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

  it('redirects unknown routes to "/"', async () => {
    window.history.pushState({}, '', '/ruta-desconocida');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
    });
    expect(screen.getByRole('heading', { name: 'Inicio', level: 1 })).toBeInTheDocument();
  });
});
