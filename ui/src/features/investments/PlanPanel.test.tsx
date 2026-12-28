import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { PlanPanel } from './PlanPanel.tsx';

vi.mock('axios', { spy: true });

const brokers = [{ key: 'gbm', label: 'GBM' }, { key: 'ibkr', label: 'Interactive Brokers' }];
const row = (over = {}) => ({
  symbol: 'IVV', instrument_type: 'etf', sleeve: 'indizada', target_pct: 80, value_mxn_cents: 100_000, current_pct: 50,
  after_pct: 78.5, price_mxn: '120.5', price_date: '2026-01-02', units: '3', buy_mxn_cents: 36_150, ...over,
});
const saved = (over = {}) => ({
  plan: {
    monthly_cents: 50_000, company_limit_pct: '25.00', broker: 'gbm',
    targets: [{ symbol: 'IVV', instrument_type: 'etf', sleeve: 'indizada', target_pct: '80.00' }, { symbol: 'ACME', instrument_type: 'accion_mx', sleeve: 'patrimonial', target_pct: '20.00' }],
  },
  status: {
    amount_cents: 50_000, rows: [row(), row({ symbol: 'ACME', sleeve: 'patrimonial', instrument_type: 'accion_mx', target_pct: 20, units: '0', buy_mxn_cents: 0 })],
    sleeves: [{ key: 'indizada', target_pct: 80, current_pct: 50 }, { key: 'patrimonial', target_pct: 20, current_pct: 50 }],
    fee_mxn_cents: 105, leftover_mxn_cents: 13_745, broker_costs: [{ key: 'gbm', label: 'GBM', cost_mxn_cents: 105, missing_symbols: [] }],
    unknown_symbols: [], outside: [], heavy_companies: [{ symbol: 'ACME', pct: 50 }], same_index: [], ...over,
  },
  brokers, disclaimer: 'Es aritmética.',
});

describe('PlanPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refuses a mix that does not add up to 100%, then saves it', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { plan: null, status: null, brokers, disclaimer: '' } });
    vi.mocked(axios.put).mockResolvedValue({ data: { saved: true } });
    renderWithQuery(<PlanPanel />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Aportación mensual (MXN)'), '500');
    await user.type(screen.getByLabelText('Clave del instrumento 1'), 'ivv');
    await user.type(screen.getByLabelText('Porcentaje del instrumento 1'), '80');
    await user.click(screen.getByRole('button', { name: 'Guardar plan' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Tu mezcla suma 80%');
    expect(axios.put).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Agregar instrumento' }));
    await user.type(screen.getByLabelText('Clave del instrumento 2'), 'acme');
    await user.selectOptions(screen.getByLabelText('Parte del instrumento 2'), 'patrimonial');
    await user.type(screen.getByLabelText('Porcentaje del instrumento 2'), '20');
    await user.click(screen.getByRole('button', { name: 'Guardar plan' }));
    expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/investments/plan'), {
      monthly_cents: 50_000, company_limit_pct: null, broker: 'gbm',
      targets: [{ symbol: 'IVV', instrument_type: 'etf', sleeve: 'indizada', target_pct: '80' }, { symbol: 'ACME', instrument_type: 'etf', sleeve: 'patrimonial', target_pct: '20' }],
    });
  });

  it('shows what to buy, what is left and the warnings, and recalculates with another amount', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: saved() });
    renderWithQuery(<PlanPanel />);
    const line = await screen.findByRole('row', { name: /IVV/ });
    expect(within(line).getByText(/3 títulos/)).toBeInTheDocument();
    expect(screen.getByText(/Te quedan \$137\.45 en efectivo/)).toBeInTheDocument();
    expect(screen.getByText(/ACME pesa 50%/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Dinero para invertir (MXN)'));
    await user.type(screen.getByLabelText('Dinero para invertir (MXN)'), '900');
    await user.click(screen.getByRole('button', { name: 'Repartir' }));
    expect(vi.mocked(axios.get).mock.lastCall?.[1]).toMatchObject({ params: { amount_cents: 90_000 } });
  });

  it('says which holding needs a price instead of splitting', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: saved({ unknown_symbols: ['IVV'], leftover_mxn_cents: null }) });
    renderWithQuery(<PlanPanel />);
    expect(await screen.findByText(/No se puede repartir todavía.*IVV/)).toBeInTheDocument();
    expect(screen.queryByText(/en efectivo/)).not.toBeInTheDocument();
  });
});
