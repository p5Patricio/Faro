import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'vitest-axe';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { DosingPanel } from './DosingPanel.tsx';

vi.mock('axios', { spy: true });

const result = {
  ticker: 'SPY', scenario: 'lump', months: 12, from: '2020-01-02', to: '2026-12-28', starts: 1500, separate_periods: 6,
  contributed_cents: 12_000_000, ties: 0, difference_cents: 600_000, difference_pct: 5, note: 'No incluye impuestos.',
  now: { wins: 1_125, margin_cents: 900_000, final_cents: 13_600_000, worst_fall_pct: -28.48, worst_fall_start: '2021-11-29' },
  wait: { wins: 375, margin_cents: 500_000, final_cents: 12_700_000, worst_fall_pct: -17.68, worst_fall_start: '2021-07-02' },
};

describe('DosingPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('compares both options over every date and shows the period behind the answer', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: result });
    const { container } = renderWithQuery(<DosingPanel />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Monto total (MXN)'), '120,000');
    await user.click(screen.getByRole('button', { name: 'Comparar' }));

    expect(await screen.findByText('«Invertir todo el primer día» ganó en 1,125 de 1,500 fechas (75%)')).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/simulator/dosing'), {
      ticker: 'SPY', scenario: 'lump', amount_cents: 12_000_000, months: 12, cash_yield_pct: '0', broker: 'gbm',
    });
    expect(screen.getByText(/\$6,000\.00 \(5\.00% de los \$120,000\.00 aportados\) a favor de «Invertir todo/)).toBeInTheDocument();
    const spread = within(screen.getByRole('row', { name: /Repartirlo cada mes/ }));
    expect(spread.getByText('375 (25%)')).toBeInTheDocument();
    expect(spread.getByText(/-17\.68%/)).toBeInTheDocument();
    expect(screen.getByText(/2 ene 2020 al 28 dic 2026.*caben 6 periodos de 12 meses/)).toBeInTheDocument();
    expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
  });

  it('explains that investing each month from income is not a pile of cash waiting', async () => {
    renderWithQuery(<DosingPanel />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Tu situación'), 'income');
    expect(screen.getByText(/no hay un monto esperando/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Comparar' }));
    expect(screen.getByText(/Escribe un monto entre 100 y cien millones/)).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });
});
