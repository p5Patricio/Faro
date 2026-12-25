import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import { TaxPanel } from './TaxPanel.tsx';

vi.mock('axios', { spy: true });

const event = (over = {}) => ({
  date: '2027-01-18', title: 'Pago provisional dic-2026', kind: 'fiscal', status: 'INFERIDO', source_url: 'https://x.mx', days_left: 26, ...over,
});
const deductions = {
  year: 2026, used_cents: 1_000_000, remaining_cents: 6_500_000, cash_excluded_cents: 5000, other_currency_count: 0,
  by_use: [{ uso_cfdi: 'D10', label: 'Colegiaturas', total_cents: 900, outside_cap_reason: 'Decreto aparte.' }],
  cap: { cap_cents: 7_500_000, limited_by: 'ingresos' }, reason: null, note: 'Hoja de trabajo.',
  sources: [{ key: 'uma', status: 'ambiguo', source_url: 'https://x.mx', consulted: '2026-10-12', note: 'Qué UMA usar.' }],
};
const discrepancy = {
  year: 2026, recorded_income_cents: 1, recorded_expense_cents: 1, unconverted_transactions: 0, net_invested_cents: 0, outflows_cents: 60_000_000,
  declared_income_cents: 50_000_000, difference_cents: 10_000_000, outflows_exceed_income: true, note: 'Informativo.', source_url: 'https://x.mx',
};

describe('TaxPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(axios.get).mockImplementation(async (url) => ({
      data: String(url).includes('/spaces') ? [] : { today: '2026-12-23', note: 'Nota.', events: [event(), event({ title: 'FOMC decisión', kind: 'macro' })] },
    }));
    vi.mocked(axios.post).mockImplementation(async (url) => ({ data: String(url).includes('deductions') ? deductions : discrepancy }));
  });

  it('lists tax dates first and says when a date was worked out from the law', async () => {
    renderWithQuery(<TaxPanel />);
    expect(await screen.findByText(/Pago provisional dic-2026/)).toHaveTextContent('en 26 días');
    expect(screen.getByText(/Calculada con la ley/)).toBeInTheDocument();
    expect(screen.queryByText(/FOMC/)).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('checkbox', { name: /Banxico/ }));
    expect(screen.getByText(/FOMC/)).toBeInTheDocument();
  });

  it('sends the income in the body and shows the cap and the comparison', async () => {
    renderWithQuery(<TaxPanel />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('ingresos totales');
    expect(axios.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Ingresos totales del año (MXN)'), '500000');
    await user.click(screen.getByRole('button', { name: 'Revisar' }));
    expect(await screen.findByText(/^Te quedan \$65,000/)).toBeInTheDocument();
    expect(screen.getByText(/superan lo declarado por \$100,000/)).toBeInTheDocument();
    expect(screen.getByText(/Dato por confirmar: Qué UMA usar/)).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/deductions'), expect.objectContaining({ total_income_cents: 50_000_000 }));
  });
});
