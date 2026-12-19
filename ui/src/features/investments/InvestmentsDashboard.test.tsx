import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { InvestmentsDashboard } from './InvestmentsDashboard.tsx';
import { decimalToCents, formatQuantity } from './api.ts';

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
        symbol: 'VOO',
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

    expect(await screen.findByText('VOO')).toBeInTheDocument();
    expect(screen.getByText(/8,625\.00/)).toBeInTheDocument();
    expect(screen.getByText('Ganancia o pérdida en ventas')).toBeInTheDocument();
    expect(screen.getByText('Informativo: no es un cálculo de impuestos.')).toBeInTheDocument();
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
      symbol: 'VOO',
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
    await screen.findByText('VOO');
    expect(screen.queryByText(/Tu última operación registrada es del/)).not.toBeInTheDocument();
    second.unmount();

    mockWithTx([]);
    renderWithQuery(<InvestmentsDashboard now={now} />);
    await screen.findByText('VOO');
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

describe('formatQuantity', () => {
  it('drops trailing zeros and groups thousands without a float round trip', () => {
    expect(formatQuantity('69.0000000000')).toBe('69');
    expect(formatQuantity('5660.0000000000')).toBe('5,660');
    expect(formatQuantity('0.1250000000')).toBe('0.125');
    expect(formatQuantity('12345678901234567890.5')).toBe('12,345,678,901,234,567,890.5');
  });
});
