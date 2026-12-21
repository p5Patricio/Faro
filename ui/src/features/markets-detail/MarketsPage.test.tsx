import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { MarketsPage } from './MarketsPage.tsx';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    isAxiosError: (error: { isAxiosError?: boolean }) => Boolean(error?.isAxiosError),
  },
}));

const DB_UNAVAILABLE_DETAIL =
  'La base de datos no está disponible; falta información aquí hasta que vuelva a responder.';

const DEFAULT_RISK_RESPONSE = {
  source: 'default',
  is_default: true,
  profile: {
    name: 'default',
    max_position_size: 0.1,
    min_confidence_to_trade: 0.6,
    max_expected_risk: 0.05,
    stop_loss: 0.02,
    take_profit: 0.04,
    allow_short: true,
  },
};

const api503 = () =>
  Promise.reject({
    isAxiosError: true,
    response: { status: 503, data: { detail: DB_UNAVAILABLE_DETAIL } },
  });

function baseMock(overrides: Record<string, () => Promise<unknown>> = {}) {
  vi.mocked(axios.get).mockImplementation((url: string) => {
    for (const [match, handler] of Object.entries(overrides)) {
      if (url.includes(match)) return handler();
    }
    if (url.endsWith('/assets')) {
      return Promise.resolve({ data: [{ id: '1', ticker: 'AAPL', name: 'Apple Inc.', asset_class: 'equity' }] });
    }
    if (url.endsWith('/health')) {
      return Promise.resolve({
        data: { status: 'degraded', environment: 'test', timestamp: '2026-12-18T12:00:00Z', checks: {} },
      });
    }
    if (url.includes('/risk-profile')) {
      return Promise.resolve({ data: DEFAULT_RISK_RESPONSE });
    }
    if (url.includes('/analysis/AAPL')) {
      return Promise.resolve({
        data: {
          ticker: 'AAPL',
          timestamp: '2026-12-18T12:00:00Z',
          source: 'prediction',
          analysis: { signal: 'HOLD', confidence: 0.5 },
        },
      });
    }
    if (
      url.includes('/prices/') ||
      url.includes('/predictions/') ||
      url.includes('/backtests/') ||
      url.includes('/paper-trading-runs/')
    ) {
      return Promise.resolve({ data: [] });
    }
    return Promise.resolve({ data: null });
  });
}

describe('MarketsPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(axios.get).mockReset();
    vi.mocked(axios.put).mockReset();
  });

  it('shows the 503 detail inside MissingData on the price section', async () => {
    baseMock({ '/prices/AAPL': api503 });

    renderWithQuery(<MarketsPage />);

    const priceHeading = await screen.findByRole('heading', { name: 'Precio' });
    const priceSection = priceHeading.closest('section')!;
    const status = await within(priceSection).findByRole('status');

    expect(status).toHaveTextContent('Falta información aquí');
    expect(status).toHaveTextContent(DB_UNAVAILABLE_DETAIL);
    expect(within(priceSection).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('shows MissingData instead of HOLD/Indicadores/Fallback when analysis fails', async () => {
    baseMock({ '/analysis/AAPL': api503 });

    renderWithQuery(<MarketsPage />);

    const tickerHeading = await screen.findByRole('heading', { name: 'AAPL' });
    const hero = tickerHeading.closest('section')!;
    expect(await within(hero).findByText(DB_UNAVAILABLE_DETAIL)).toBeInTheDocument();
    expect(within(hero).getByRole('status')).toHaveTextContent('Falta información aquí');
    expect(within(hero).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(within(hero).queryByText('Mantener')).not.toBeInTheDocument();
    expect(within(hero).queryByText('Distribución del modelo')).not.toBeInTheDocument();

    const modelSection = screen.getByRole('heading', { name: 'Modelo' }).closest('section')!;
    expect(within(modelSection).getByRole('status')).toHaveTextContent(DB_UNAVAILABLE_DETAIL);
    expect(screen.queryByText('Fallback')).not.toBeInTheDocument();
    expect(screen.queryByText('Indicadores')).not.toBeInTheDocument();
    expect(screen.getByText('Falta información')).toBeInTheDocument();
  });

  it('shows MissingData with retry when /assets fails instead of staying in loading state', async () => {
    baseMock({ '/assets': api503 });

    renderWithQuery(<MarketsPage />);

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Falta información aquí');
    expect(status).toHaveTextContent(DB_UNAVAILABLE_DETAIL);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando activos…')).not.toBeInTheDocument();
  });

  it('passes alerts and paperRuns errors to their panels instead of empty states', async () => {
    const user = userEvent.setup();
    baseMock({
      '/alerts/AAPL': api503,
      '/paper-trading-runs/AAPL': api503,
      '/paper-trading/AAPL': () =>
        Promise.resolve({
          data: {
            ticker: 'AAPL',
            timestamp: '2026-12-18T12:00:00Z',
            metrics: { signal_count: 0, active_signal_count: 0, open_position: 'FLAT' },
            timeline: [],
          },
        }),
    });

    renderWithQuery(<MarketsPage />);

    await screen.findByRole('heading', { name: 'AAPL' });
    await user.click(screen.getByRole('button', { name: /Revisar/ }));
    const alertsSection = (await screen.findByRole('heading', { name: 'Alertas' })).closest('section')!;
    expect(await within(alertsSection).findByText(DB_UNAVAILABLE_DETAIL)).toBeInTheDocument();
    expect(within(alertsSection).getByRole('status')).toHaveTextContent('Falta información aquí');
    expect(within(alertsSection).queryByText('Sin lectura operativa.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Simulación del modelo' }));
    const runsSection = (await screen.findByRole('heading', { name: 'Simulaciones guardadas' })).parentElement!.parentElement!.parentElement!;
    expect(await within(runsSection).findByText(DB_UNAVAILABLE_DETAIL)).toBeInTheDocument();
    expect(within(runsSection).queryByText('Aún no hay simulaciones guardadas')).not.toBeInTheDocument();
  });

  it('shows MissingData when /risk-profile fails and labels is_default profiles honestly', async () => {
    baseMock({ '/risk-profile': api503 });
    const { unmount } = renderWithQuery(<MarketsPage />);

    const riskSection = (await screen.findByRole('heading', { name: 'Riesgo' })).closest('section')!;
    expect(await within(riskSection).findByRole('status')).toHaveTextContent(DB_UNAVAILABLE_DETAIL);
    unmount();

    baseMock();
    renderWithQuery(<MarketsPage />);

    const defaultRiskSection = (await screen.findByRole('heading', { name: 'Riesgo' })).closest('section')!;
    expect(
      await within(defaultRiskSection).findByText('Perfil predeterminado (aún no guardas uno)'),
    ).toBeInTheDocument();
  });

  it('shows plain Spanish model labels and keeps raw identifiers only inside collapsed Detalles técnicos', async () => {
    baseMock({
      '/analysis/AAPL': () =>
        Promise.resolve({
          data: {
            ticker: 'AAPL',
            timestamp: '2026-12-18T12:00:00Z',
            source: 'prediction',
            analysis: {
              signal: 'BUY',
              confidence: 0.72,
              reasons: ['Modelo extra_trees:auto_20261026', 'Feature set technical_v2'],
              model: {
                name: 'extra_trees',
                version: 'auto_20261026',
                feature_set: 'technical_v2',
                label_method: 'triple_barrier',
                run_id: 'run-9876',
              },
            },
          },
        }),
    });

    const { unmount } = renderWithQuery(<MarketsPage />);

    const modelSection = (await screen.findByRole('heading', { name: 'Modelo' })).closest('section')!;
    expect(within(modelSection).getByText('Modelo de árboles (Extra Trees)')).toBeInTheDocument();
    expect(within(modelSection).getByText('Indicadores técnicos v2')).toBeInTheDocument();
    expect(within(modelSection).getByText('Etiquetado por barreras de precio')).toBeInTheDocument();

    const details = modelSection.querySelector('details')!;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);
    expect(within(details).getByText('Detalles técnicos')).toBeInTheDocument();
    expect(within(details).getByText('extra_trees')).toBeInTheDocument();
    expect(within(details).getByText('auto_20261026')).toBeInTheDocument();
    expect(within(details).getByText('technical_v2')).toBeInTheDocument();
    expect(within(details).getByText('triple_barrier')).toBeInTheDocument();
    expect(within(details).getByText('run-9876')).toBeInTheDocument();

    // Clone the hero and model section without <details> to prove raw identifiers do not leak outside.
    const modelOutsideDetails = modelSection.cloneNode(true) as HTMLElement;
    modelOutsideDetails.querySelectorAll('details').forEach((el) => el.remove());
    expect(modelOutsideDetails.textContent).not.toContain('extra_trees');
    expect(modelOutsideDetails.textContent).not.toContain('auto_20261026');
    expect(modelOutsideDetails.textContent).not.toContain('technical_v2');
    expect(modelOutsideDetails.textContent).not.toContain('triple_barrier');
    expect(modelOutsideDetails.textContent).not.toContain('run-9876');

    const hero = screen.getByRole('heading', { name: 'AAPL' }).closest('section')!;
    expect(within(hero).getByText('Modelo de árboles (Extra Trees)')).toBeInTheDocument();
    expect(within(hero).getByText('Indicadores técnicos v2')).toBeInTheDocument();
    expect(hero.textContent).not.toContain('extra_trees');
    expect(hero.textContent).not.toContain('technical_v2');
    unmount();

    baseMock({
      '/analysis/AAPL': () =>
        Promise.resolve({
          data: {
            ticker: 'AAPL',
            timestamp: '2026-12-18T12:00:00Z',
            source: 'prediction',
            analysis: {
              signal: 'HOLD',
              confidence: 0.55,
              model: { name: 'custom_net_v9', version: 'v1' },
            },
          },
        }),
    });

    renderWithQuery(<MarketsPage />);

    const unknownModelSection = (await screen.findByRole('heading', { name: 'Modelo' })).closest('section')!;
    expect(within(unknownModelSection).getByText('Modelo propio')).toBeInTheDocument();
    const unknownDetails = unknownModelSection.querySelector('details')!;
    expect(unknownDetails.open).toBe(false);
    expect(within(unknownDetails).getByText('custom_net_v9')).toBeInTheDocument();
    const unknownOutside = unknownModelSection.cloneNode(true) as HTMLElement;
    unknownOutside.querySelectorAll('details').forEach((el) => el.remove());
    expect(unknownOutside.textContent).not.toContain('custom_net_v9');
  });

  it('shows DataBadge freshness and Desactualizado marks for stale prediction (>3d) and stale model (>30d)', async () => {
    const nowMs = Date.parse('2026-12-18T18:00:00Z');
    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(nowMs);
    try {
      baseMock({
        '/analysis/AAPL': () =>
          Promise.resolve({
            data: {
              ticker: 'AAPL',
              timestamp: '2026-12-18T18:00:00Z',
              source: 'prediction',
              analysis: {
                signal: 'BUY',
                confidence: 0.72,
                prediction_timestamp: '2026-12-10T18:00:00Z',
                model: {
                  name: 'extra_trees',
                  version: 'auto_AAPL_20261026020907',
                  trained_at: '2026-10-26T02:09:07+00:00',
                  feature_set: 'technical_v2',
                  label_method: 'triple_barrier',
                },
              },
            },
          }),
      });

      const { unmount } = renderWithQuery(<MarketsPage />);

      const hero = (await screen.findByRole('heading', { name: 'AAPL' })).closest('section')!;
      expect(within(hero).getByText('Predicción')).toBeInTheDocument();
      expect(within(hero).getByText('Modelo')).toBeInTheDocument();
      expect(within(hero).getAllByText('Desactualizado')).toHaveLength(2);

      const modelSection = screen.getByRole('heading', { name: 'Modelo' }).closest('section')!;
      expect(within(modelSection).getByText('Entrenamiento')).toBeInTheDocument();
      expect(within(modelSection).getByText('Desactualizado')).toBeInTheDocument();
      unmount();

      baseMock({
        '/analysis/AAPL': () =>
          Promise.resolve({
            data: {
              ticker: 'AAPL',
              timestamp: '2026-12-18T18:00:00Z',
              source: 'prediction',
              analysis: {
                signal: 'HOLD',
                confidence: 0.6,
                prediction_timestamp: '2026-12-18T12:00:00Z',
                model: {
                  name: 'extra_trees',
                  version: 'auto_AAPL_20261210000000',
                  trained_at: '2026-12-10T00:00:00+00:00',
                },
              },
            },
          }),
      });

      renderWithQuery(<MarketsPage />);

      const freshHero = (await screen.findByRole('heading', { name: 'AAPL' })).closest('section')!;
      expect(within(freshHero).queryByText('Desactualizado')).not.toBeInTheDocument();
    } finally {
      dateNowSpy.mockRestore();
    }
  });
});
