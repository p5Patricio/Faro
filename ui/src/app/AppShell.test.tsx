import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import App from '../App.tsx';
import { THEME_STORAGE_KEY } from '../lib/theme.ts';
import { SPACE_STORAGE_KEY } from '../features/finance/space.ts';
import { renderWithQuery } from '../test/renderWithQuery.tsx';

vi.mock('axios');

function setStartViewTransition(fn: ((cb: () => void) => { ready: Promise<void> }) | undefined) {
  Object.defineProperty(document, 'startViewTransition', {
    value: fn,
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
    if (originalStartViewTransitionDescriptor) {
      Object.defineProperty(document, 'startViewTransition', originalStartViewTransitionDescriptor);
    } else {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
    vi.restoreAllMocks();
  });

  it('shows exactly four sections in the sidebar and opens one with a single click', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    const sidebar = screen.getByRole('navigation', { name: 'Navegación principal' });
    const links = within(sidebar).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Inicio', 'Dinero', 'Mercados', 'Ajustes']);
    expect(within(sidebar).getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(sidebar).getByRole('link', { name: 'Mercados' }));

    await waitFor(() => expect(window.location.pathname).toBe('/mercados'));
    expect(within(sidebar).getByRole('link', { name: 'Mercados' })).toHaveAttribute('aria-current', 'page');
    const tabs = screen.getByRole('navigation', { name: 'Secciones de Mercados' });
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Señales',
      'Panorama',
      'Macro',
      'Mapa de calor',
      'Buscador',
      'ETFs',
      'Simulador',
      'Bots',
      'Diario',
    ]);
  });

  it.each([
    ['/finanzas', '/dinero'],
    ['/inversiones', '/dinero/inversiones'],
    ['/panorama', '/mercados/panorama'],
    ['/macro', '/mercados/macro'],
    ['/mapa-de-calor', '/mercados/mapa-de-calor'],
    ['/telegram', '/ajustes'],
  ])('redirects the old URL %s to %s', async (from, to) => {
    window.history.pushState({}, '', from);
    renderWithQuery(<App />);

    await waitFor(() => expect(window.location.pathname).toBe(to));
  });

  it('jumps to a page from the Ctrl K palette', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Ir a' });
    await user.type(within(dialog).getByRole('textbox'), 'macro');
    expect(within(dialog).getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{Enter}');

    await waitFor(() => expect(window.location.pathname).toBe('/mercados/macro'));
    expect(screen.queryByRole('dialog', { name: 'Ir a' })).not.toBeInTheDocument();
  });

  it('toggles data-theme and persists faro:theme', async () => {
    const user = userEvent.setup();
    renderWithQuery(<App />);

    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(screen.getAllByRole('button', { name: 'Cambiar a tema claro' })[0]);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    await user.click(screen.getAllByRole('button', { name: 'Cambiar a tema oscuro' })[0]);

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('redirects unknown routes to "/"', async () => {
    window.history.pushState({}, '', '/ruta-desconocida');
    renderWithQuery(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
    });
  });
  it('keeps Mis papás money-only: no Mercados or Ajustes in the sidebar and their URLs go back to Home', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'familia');
    vi.mocked(axios.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/finance/spaces')
          ? [{ slug: 'personal', name: 'Mis finanzas' }, { slug: 'familia', name: 'Mis papás' }]
          : { items: [] },
      }),
    );
    window.history.pushState({}, '', '/mercados/macro');
    renderWithQuery(<App />);

    const sidebar = screen.getByRole('navigation', { name: 'Navegación principal' });
    await waitFor(() =>
      expect(within(sidebar).getAllByRole('link').map((link) => link.textContent)).toEqual(['Inicio', 'Dinero']),
    );
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    window.history.pushState({}, '', '/ajustes');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});
