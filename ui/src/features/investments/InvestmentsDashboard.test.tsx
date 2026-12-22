import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { InvestmentsDashboard } from './InvestmentsDashboard.tsx';
import { decimalToCents, formatGain, formatQuantity } from './api.ts';

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    put: vi.fn(),
    isAxiosError: (error: { isAxiosError?: boolean }) => Boolean(error?.isAxiosError),
  },
}));

const RESPONSES: Record<string, unknown> = {
  accounts: [{ id: 'a1', name: 'GBM SIC', broker: 'GBM', currency: 'MXN' }],
  positions: {
    disclaimer: 'Informativo: no es un cálculo de impuestos.',
    positions: [
      {
        account_id: 'a1',
        account_name: 'GBM SIC',
        symbol: 'SPY',
        instrument_type: 'etf',
        quantity: '3',
        cost_basis_mxn_cents: 2_587_500,
        average_cost_mxn_cents: '862500.0000',
      },
    ],
  },
  transactions: [],
  retentions: {
    year: 2026,
    documents: [],
    reconciliation: [],
    warnings: [],
    disclaimer: 'Informativo.',
  },
  worksheet: {
    year: 2026,
    disclaimer: 'x',
    summary: [{ account_id: 'a1', concept: 'sale_gain', amount_mxn_cents: 217_500, tax_withheld_mxn_cents: 0 }],
  },
};

describe('InvestmentsDashboard', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
  });

  it('shows positions with their MXN average cost and the yearly totals', async () => {
    vi.mocked(axios.get).mockImplementation(async (url: string) => ({
      data: RESPONSES[url.split('/').pop() as string],
    }));

    renderWithQuery(<InvestmentsDashboard />);

    expect(await screen.findByText('SPY')).toBeInTheDocument();
    expect(screen.getByText(/8,625\.00/)).toBeInTheDocument();
    expect(screen.getByText('Ganancia o pérdida en ventas')).toBeInTheDocument();
    expect(screen.getByText('Informativo: no es un cálculo de impuestos.')).toBeInTheDocument();
  });

  it('shows what the positions are worth and prefills a split that was never recorded', async () => {
    const base = { account_id: 'a1', account_name: 'GBM SIC', instrument_type: 'etf', average_cost_mxn_cents: null };
    const market = { ticker: 'X', price_date: '2026-12-21', value_mxn_cents: null, gain_mxn_cents: null, gain_pct: null, suggested_split_factor: null };
    const positions = {
      disclaimer: 'x',
      positions: [
        { ...base, symbol: 'AAA', quantity: '2', cost_basis_mxn_cents: 351_000, market: { ...market, status: 'valued', value_mxn_cents: 440_000, gain_mxn_cents: 89_000, gain_pct: 25.36 } },
        { ...base, symbol: 'BBB *', quantity: '3', cost_basis_mxn_cents: 525_000, market: { ...market, status: 'split_pending', suggested_split_factor: '4' } },
      ],
      valuation: { value_mxn_cents: 440_000, cost_mxn_cents: 351_000, gain_mxn_cents: 89_000, gain_pct: 25.36, as_of: '2026-12-21', valued_count: 1, total_count: 2 },
    };
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      const key = url.split('/').pop() as string;
      return { data: key === 'positions' ? positions : RESPONSES[key] };
    });
    const user = userEvent.setup();
    renderWithQuery(<InvestmentsDashboard />);

    expect(await screen.findByText('Valen hoy')).toBeInTheDocument();
    expect(screen.getAllByText('+$890.00 (+25.4%)')).toHaveLength(2);
    expect(screen.getByText(/Suma 1 de 2 posiciones/)).toBeInTheDocument();
    expect(screen.getByText('Revisa el split')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Registrar split' }));

    expect(screen.getByLabelText('Emisora o símbolo')).toHaveValue('BBB *');
    expect(screen.getByLabelText('Factor del split')).toHaveValue('4');
    expect(screen.getByLabelText('Fecha de la operación')).toHaveValue('');
    expect(screen.getByLabelText('Fecha de la operación')).toHaveFocus();
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('explains when the migration has not been applied', async () => {
    vi.mocked(axios.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 503, data: { detail: 'falta aplicar la migración 0016.' } },
    });

    renderWithQuery(<InvestmentsDashboard />);

    expect(await screen.findByText('falta aplicar la migración 0016.')).toBeInTheDocument();
  });

  it('focuses the operation symbol input from an empty-state action', async () => {
    vi.mocked(axios.get).mockImplementation(async (url: string) => ({
      data: RESPONSES[url.split('/').pop() as string],
    }));
    const user = userEvent.setup();
    renderWithQuery(<InvestmentsDashboard />);

    const [button] = await screen.findAllByRole('button', { name: '+ Registrar operación' });
    await user.click(button);

    expect(screen.getByLabelText('Emisora o símbolo')).toHaveFocus();
  });

  it('shows the stale-operations banner at 46 days and hides it at 30 days or when empty', async () => {
    const now = new Date(2026, 11, 18);
    const makeTx = (trade_date: string) => ({
      client_id: 'tx-1',
      account_id: 'a1',
      trade_date,
      kind: 'buy',
      symbol: 'SPY',
      instrument_type: 'etf',
      quantity: '1',
      amount_cents: 100_000,
      fee_cents: 0,
      tax_withheld_cents: 0,
      currency: 'MXN',
      fx_rate_to_mxn: null,
      fx_rate_date: null,
    });
    const mockWithTx = (transactions: unknown[]) => {
      vi.mocked(axios.get).mockImplementation(async (url: string) => {
        const key = url.split('/').pop() as string;
        return { data: key === 'transactions' ? transactions : RESPONSES[key] };
      });
    };

    mockWithTx([makeTx('2026-11-02')]);
    const { unmount } = renderWithQuery(<InvestmentsDashboard now={now} />);
    const bannerText = await screen.findByText(
      'Tu última operación registrada es del 2 de noviembre de 2026. Si hiciste movimientos después, regístralos para que tus posiciones estén al día.',
    );
    expect(bannerText.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    unmount();

    mockWithTx([makeTx('2026-11-18')]);
    const second = renderWithQuery(<InvestmentsDashboard now={now} />);
    await screen.findByText('SPY');
    expect(screen.queryByText(/Tu última operación registrada es del/)).not.toBeInTheDocument();
    second.unmount();

    mockWithTx([]);
    renderWithQuery(<InvestmentsDashboard now={now} />);
    await screen.findByText('SPY');
    expect(screen.queryByText(/Tu última operación registrada es del/)).not.toBeInTheDocument();
  });
});

describe('decimalToCents', () => {
  it('converts by string arithmetic and rejects malformed amounts', () => {
    expect(decimalToCents('1,234.5')).toBe(123_450);
    expect(decimalToCents('0.07')).toBe(7);
    expect(decimalToCents('1.234')).toBeNull();
    expect(decimalToCents('-5')).toBeNull();
  });
});

describe('formatGain', () => {
  it('signs the amount and the percentage', () => {
    expect(formatGain(-12_345, -3.21)).toBe('−$123.45 (−3.2%)');
    expect(formatGain(0, null)).toBe('$0.00');
  });
});

describe('formatQuantity', () => {
  it('drops trailing zeros and groups thousands without a float round trip', () => {
    expect(formatQuantity('69.0000000000')).toBe('69');
    expect(formatQuantity('5660.0000000000')).toBe('5,660');
    expect(formatQuantity('0.1250000000')).toBe('0.125');
    expect(formatQuantity('12345678901234567890.5')).toBe('12,345,678,901,234,567,890.5');
  });
});
