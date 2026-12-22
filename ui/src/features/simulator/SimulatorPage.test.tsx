import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { SimulatorPage } from './SimulatorPage.tsx';

vi.mock('axios');

const portfolio = { id: 'p1', name: 'FIBRAs a 5 años', notes: null, created_at: '2026-12-21T00:00:00Z' };
const point = (date: string, value: number, gspc: number, mxx: number) =>
  ({ date, value_cents: value, invested_cents: 100_000, dividends_cents: 0, '^GSPC': gspc, '^MXX': mxx });
const detail = {
  portfolio,
  trades: [{ id: 't1', ticker: 'ZZFIB11.MX', side: 'buy', trade_date: '2026-06-01', quantity: '10', fee_cents: 0 }],
  positions: [{ ticker: 'ZZFIB11.MX', quantity: '10', value_cents: 120_000 }],
  series: [point('2026-06-01', 100_000, 100_000, 100_000), point('2026-12-18', 120_000, 110_000, 95_000)],
  summary: { as_of: '2026-12-18', value_cents: 120_000, invested_cents: 100_000, gain_cents: 20_000, gain_pct: 20,
             dividends_cents: 3_500, benchmarks: { '^GSPC': 110_000, '^MXX': 95_000 } },
  disclaimer: 'Simulación informativa: no es una predicción.',
};

const projection = {
  years: 3, note: 'Rango posible, no predicción.', data_sufficient: true, as_of: '2026-12-18', value_cents: 120_000,
  history_from: '2020-01-02', history_days: 1700,
  points: [{ month: 0, p10: 120_000, p50: 120_000, p90: 120_000 }, { month: 36, p10: 90_000, p50: 150_000, p90: 240_000 }],
};

const valuation = {
  items: [{ ticker: 'ZZFIB11.MX', available: false, reason: 'La SEC solo publica estados financieros de empresas de EE. UU.', dividend_yield: 7.25 }],
  medians: { pe: 25, pb: 5, debt_to_equity: 0.6, roe: 19.5, dividend_yield: 2.1 },
  note: 'Métricas informativas, no una recomendación.',
  dividend_note: 'Rendimiento por dividendo: sin dato.',
};

describe('SimulatorPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(axios.get).mockImplementation((url: string) =>
      Promise.resolve({ data: url.endsWith('/portfolios') ? [portfolio] : url.endsWith('/projection') ? projection : url.endsWith('/valuation') ? valuation : detail }));
  });

  it('shows the selected simulation against the same money in the indices', async () => {
    renderWithQuery(<SimulatorPage />);

    expect(await screen.findAllByText('$1,200.00')).toHaveLength(2); // tile + legend readout
    expect(screen.getByText('$200.00 (+20%)')).toBeInTheDocument();
    expect(screen.getByText('Incluye $35.00 de dividendos en efectivo')).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Leyenda' });
    expect(within(legend).getByText(/S&P 500/)).toBeInTheDocument();
    expect(screen.getByText('ZZFIB11.MX')).toBeInTheDocument();
    expect(screen.getByText(/no es una predicción/)).toBeInTheDocument();
    const range = await screen.findByRole('list', { name: 'Leyenda del rango' });
    expect(range).toHaveTextContent('8 de cada 10 escenarios: $900.00 a $2,400.00');
    expect(range).toHaveTextContent('Escenario de en medio: $1,500.00');
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/portfolios/p1/projection'), { params: { years: 3 } });
    expect(await screen.findByText(/Sin dato: La SEC solo publica/)).toBeInTheDocument();
    expect(screen.getByText('7.25%')).toBeInTheDocument();
    expect(screen.getByText('Mediana S&P 100').closest('tr')).toHaveTextContent('19.5%');
  });

  it('sends a trade and shows the server reason when it is refused', async () => {
    vi.mocked(axios.post).mockRejectedValue({
      isAxiosError: true, response: { data: { detail: 'No puedes vender más ZZFIB11.MX de los que tienes en la simulación.' } },
    });
    renderWithQuery(<SimulatorPage />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText(/Clave/), 'zzfib11.mx');
    await user.selectOptions(screen.getByLabelText('Operación'), 'sell');
    await user.type(screen.getByLabelText('Cantidad'), '99');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));

    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining('/simulator/portfolios/p1/trades'),
      expect.objectContaining({ ticker: 'zzfib11.mx', side: 'sell', quantity: '99', fee_cents: 0 }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('No puedes vender más');
  });
});
