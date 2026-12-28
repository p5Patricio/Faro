import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { CompoundPanel } from './CompoundPanel.tsx';

vi.mock('axios', { spy: true });

const growth = (over = {}) => ({
  contributed_cents: 13_000_000, real_contributed_cents: 10_000_000, value_cents: 23_000_000, real_value_cents: 17_000_000, fee_cost_cents: 400_000,
  timeline: [{ year: 0, contributed_cents: 1_000_000, value_cents: 1_000_000, real_value_cents: 1_000_000 }, { year: 10, contributed_cents: 13_000_000, value_cents: 23_000_000, real_value_cents: 17_000_000 }],
  ...over,
});

describe('CompoundPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends what was typed and explains the result, in today\'s money too, against the other fee', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { result: growth(), compared: growth({ value_cents: 20_000_000, fee_cost_cents: 3_400_000 }), note: 'Supuestos.' } });
    renderWithQuery(<CompoundPanel />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Monto inicial (MXN)'), '10,000');
    await user.type(screen.getByLabelText('Aportación mensual (MXN)'), '1000.50');
    await user.clear(screen.getByLabelText('Años'));
    await user.type(screen.getByLabelText('Años'), '10');
    await user.type(screen.getByLabelText('Rendimiento anual (%)'), '8.5');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText(/Tendrías \$230,000\.00 en 10 años/)).toBeInTheDocument();
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/finance/compound'), {
      initial_cents: 1_000_000, monthly_cents: 100_050, years: 10, return_pct: '8.5', fee_pct: '0.25', inflation_pct: '3', compare_fee_pct: '2.5',
    });
    expect(screen.getByText(/lo que hoy compran \$170,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/Con 2\.5% anual terminarías con \$200,000\.00: \$30,000\.00 menos/)).toBeInTheDocument();
    expect(screen.getByText('Supuestos.')).toBeInTheDocument();
  });

  it('asks for the return instead of inventing one, and for some money', async () => {
    renderWithQuery(<CompoundPanel />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Calcular' }));
    expect(screen.getByText(/Escribe un monto inicial o una aportación mensual/)).toBeInTheDocument();
    expect(screen.getByText(/Escribe un rendimiento entre -50 y 30/)).toBeInTheDocument();
    expect(axios.post).not.toHaveBeenCalled();
  });
});
