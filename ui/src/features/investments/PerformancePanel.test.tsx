import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { ManualPriceForm } from './ManualPriceForm.tsx';
import { PerformancePanel } from './PerformancePanel.tsx';
import type { Position } from './api.ts';

vi.mock('axios', { spy: true });

const position = (symbol: string, ticker: string | null, status: 'valued' | 'no_price' = 'no_price') =>
  ({ account_id: 'a', symbol, instrument_type: 'fondo', market: { status, ticker } }) as Position;
const share = (key: string, pct: number) => ({ key, pct, value_mxn_cents: pct });

describe('PerformancePanel', () => {
  it('compares with each index and says what is left out', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: {
      performance: {
        since: '2025-01-02', put_in_mxn_cents: 100_000, value_mxn_cents: 115_000, gain_mxn_cents: 20_000, annual_return_pct: 20.5,
        excluded_symbols: ['FONDOX'],
        benchmarks: [
          { ticker: '^MXX', value_mxn_cents: 104_500, difference_mxn_cents: 10_500, annual_return_pct: 9.7 },
          { ticker: '^GSPC', value_mxn_cents: null, difference_mxn_cents: null, annual_return_pct: null },
        ],
      },
      parts: null,
      allocation: { by_type: [share('fibra', 60)], by_currency: [share('MXN', 100)], by_symbol: [share('FUNO11', 60)] },
    } });
    renderWithQuery(<MemoryRouter><PerformancePanel /></MemoryRouter>);
    expect(await screen.findByText(/Llevas ganado \$200.*20.50% al año/)).toBeInTheDocument();
    expect(screen.getByText(/IPC: con el mismo dinero tendrías \$1,045.*menos que hoy/)).toBeInTheDocument();
    expect(screen.getByText(/S&P 500: sin datos/)).toBeInTheDocument();
    expect(screen.getByText(/valor confiable: FONDOX/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Por moneda' })).getByText('Pesos')).toBeInTheDocument();
    expect(screen.getByText(/Guarda tu plan de inversión/)).toBeInTheDocument();
  });

  it('measures each part of the plan apart and links to the journal', async () => {
    const part = (key: string, value: number | null, difference: number) => ({
      key, since: value === null ? null : '2025-01-02', put_in_mxn_cents: 100_000, value_mxn_cents: value,
      gain_mxn_cents: value === null ? null : value - 100_000, annual_return_pct: null, excluded_symbols: [],
      benchmarks: [{ ticker: '^MXX', value_mxn_cents: 110_000, difference_mxn_cents: difference, annual_return_pct: null }],
    });
    vi.mocked(axios.get).mockResolvedValue({ data: {
      performance: part('', 230_000, 0), allocation: { by_type: [], by_currency: [], by_symbol: [] },
      parts: [part('indizada', null, 0), part('patrimonial', 130_000, 20_000), part('fuera', 90_000, -20_000)],
    } });
    renderWithQuery(<MemoryRouter><PerformancePanel /></MemoryRouter>);
    const region = async (name: string) => within(await screen.findByRole('region', { name }));
    expect((await region('Parte indizada')).getByText(/Aún no tienes compras/)).toBeInTheDocument();
    expect((await region('Parte patrimonial')).getByText(/\$200.*menos que hoy/)).toBeInTheDocument();
    expect((await region('Fuera de tu plan')).getByText(/\$200.*más que hoy/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Diario/ })).toHaveAttribute('href', '/mercados/diario');
  });
});

describe('ManualPriceForm', () => {
  beforeEach(() => vi.clearAllMocks());

  it('only offers instruments without a market price and sends the price as text', async () => {
    vi.mocked(axios.put).mockResolvedValue({ data: {} });
    renderWithQuery(<ManualPriceForm positions={[position('FONDOX', null), position('SPY', 'SPY', 'valued')]} />);
    const user = userEvent.setup();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['FONDOX']);
    await user.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect(screen.getByRole('alert')).toHaveTextContent('precio por título');
    await user.type(screen.getByLabelText('Precio por título (MXN)'), '11.5');
    await user.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect(await screen.findByText('Precio guardado.')).toBeInTheDocument();
    expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/manual-prices'), expect.objectContaining({ symbol: 'FONDOX', price_mxn: '11.5' }));
  });

  it('is hidden when every position has a market price', () => {
    renderWithQuery(<ManualPriceForm positions={[position('SPY', 'SPY', 'valued')]} />);
    expect(screen.queryByText('Precio de fondos y deuda')).not.toBeInTheDocument();
  });
});
