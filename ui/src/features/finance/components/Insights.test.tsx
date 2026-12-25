import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import { CrisisPanel } from './CrisisPanel.tsx';
import { InflationPanel } from './InflationPanel.tsx';

vi.mock('axios', { spy: true });

const drill = (over = {}) => ({
  spending_cents: 100_000, timeline: [{ month: 0, cash_cents: 1, investments_cents: 1 }], first_sale_month: 3, sold_cents: 50_000,
  runs_out_month: 5, ...over,
});
const crisis = {
  data_sufficient: true, reason: null, note: 'Ejercicio.', months_used: 2, cash_cents: 300_000, income_cents: 200_000,
  worst_falls: { '^GSPC': { fall_pct: 33.9, peak_on: '2020-02-19', low_on: '2020-03-23', since: '2016-01-04' }, '^MXX': null },
  usual: drill(), essentials: drill({ spending_cents: 40_000, first_sale_month: null, runs_out_month: null }),
};
const inflation = {
  data_sufficient: true, inflation_pct: 8.6, coverage_pct: 76.9, products_count: 5, min_products: 5, different_presentation_count: 1,
  without_quantity_count: 2, from: '2024-12-15', middle: '2025-12-15', to: '2026-12-15', note: 'Nota.',
  products: [{ description: 'Café', issuer: 'TIENDA', spent_cents: 6000, old_price_cents: 3000, new_price_cents: 3600, change_pct: 20 }],
  official: { date: '2026-11-01', value: 3.8 },
};

describe('CrisisPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('starts from the value of the investments and compares usual and essential spending', async () => {
    vi.mocked(axios.get).mockImplementation(async (url) => ({
      data: String(url).includes('/spaces') ? [{ slug: 'personal', name: 'Personal' }] : { positions: [], valuation: { value_mxn_cents: 123_450 } },
    }));
    vi.mocked(axios.post).mockResolvedValue({ data: crisis });
    renderWithQuery(<CrisisPanel />);
    const user = userEvent.setup();
    expect(await screen.findByDisplayValue('1234.50')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hacer simulacro' }));

    expect(within(await screen.findByRole('region', { name: 'Si gastas como siempre' })).getByText('El dinero se acaba en el mes 5')).toBeInTheDocument();
    const essentials = within(screen.getByRole('region', { name: 'Si recortas a lo esencial' }));
    expect(essentials.getByText('Aguantas 2 años o más')).toBeInTheDocument();
    expect(essentials.getByText('No tendrías que vender inversiones.')).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/finance/crisis'), {
      income_drop_pct: 100, months_without_income: 6, market_drop_pct: 30, extra_expense_cents: 0, investments_cents: 123_450,
    }, { params: { space: 'personal' } });
    expect(screen.getByText(/S&P 500: 33.9%/)).toBeInTheDocument();
  });

  it('refuses impossible months without calling the server', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: [] });
    renderWithQuery(<CrisisPanel />);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Durante (meses)'));
    await user.click(screen.getByRole('button', { name: 'Hacer simulacro' }));
    expect(screen.getByRole('alert')).toHaveTextContent('de 1 a 24 meses');
    expect(axios.post).not.toHaveBeenCalled();
  });
});

describe('InflationPanel', () => {
  it('shows the own figure next to the official one, and what it leaves out', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: inflation });
    renderWithQuery(<InflationPanel />);
    expect(await screen.findByText('+8.6%')).toBeInTheDocument();
    expect(screen.getByText('+3.8%')).toBeInTheDocument();
    expect(screen.getByText(/2 conceptos no tienen cantidad/)).toBeInTheDocument();
    expect(screen.getByText(/parece otra presentación/)).toBeInTheDocument();
  });

  it('does not give a figure with too few products', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { ...inflation, data_sufficient: false, inflation_pct: null, products_count: 1 } });
    renderWithQuery(<InflationPanel />);
    expect(await screen.findByText(/al menos 5 productos/)).toBeInTheDocument();
    expect(screen.queryByText('Tu inflación')).not.toBeInTheDocument();
  });
});
