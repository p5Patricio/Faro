import { render, screen, within } from '@testing-library/react';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('MarketsPage', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
    vi.mocked(axios.put).mockReset();
  });

  it('shows the 503 detail inside MissingData on the price section', async () => {
    vi.mocked(axios.get).mockImplementation((url: string) => {
      if (url.endsWith('/assets')) {
        return Promise.resolve({ data: [{ id: '1', ticker: 'AAPL', name: 'Apple Inc.', asset_class: 'equity' }] });
      }
      if (url.includes('/prices/AAPL')) {
        return Promise.reject({
          isAxiosError: true,
          response: { status: 503, data: { detail: DB_UNAVAILABLE_DETAIL } },
        });
      }
      if (url.endsWith('/health')) {
        return Promise.resolve({ data: { status: 'degraded', environment: 'test', timestamp: '2026-12-18T12:00:00Z', checks: {} } });
      }
      if (url.includes('/risk-profile')) {
        return Promise.resolve({
          data: {
            source: 'default',
            profile: {
              name: 'default',
              max_position_size: 0.1,
              min_confidence_to_trade: 0.6,
              max_expected_risk: 0.05,
              stop_loss: 0.02,
              take_profit: 0.04,
              allow_short: true,
            },
          },
        });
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
      if (url.includes('/predictions/') || url.includes('/backtests/') || url.includes('/paper-trading-runs/')) {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: null });
    });

    render(<MarketsPage />);

    const priceHeading = await screen.findByRole('heading', { name: 'Precio' });
    const priceSection = priceHeading.closest('section')!;
    const status = await within(priceSection).findByRole('status');

    expect(status).toHaveTextContent('Falta información aquí');
    expect(status).toHaveTextContent(DB_UNAVAILABLE_DETAIL);
    expect(within(priceSection).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
