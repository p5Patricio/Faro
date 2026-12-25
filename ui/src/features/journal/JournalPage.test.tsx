import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { JournalPage } from './JournalPage.tsx';

vi.mock('axios', { spy: true });

const pending = (days: number) => ({
  days, due_on: '2026-12-31', status: 'pending', asset_pct: null, index_pct: null, right: null, model_right: null,
});
const decision = (over = {}) => ({
  id: 'd1', decided_on: '2026-01-05', ticker: 'ZZUS', action: 'buy', thesis: 'Crece más.', change_my_mind: 'Bajan las ventas.',
  confidence_pct: 80, can_delete: false, benchmark: '^GSPC', model_signal: 'SELL',
  reviews: [{ ...pending(30), status: 'scored', asset_pct: 5, index_pct: 10, right: false, model_right: true }, pending(90), pending(365)],
  ...over,
});
const score = (days: number, scored: number) => ({
  days, scored, enough: false, hit_pct: scored ? 0 : null, confidence_pct: scored ? 80 : null,
  versus_model: { decisions: scored, user_hits: 0, model_hits: scored },
});
const journal = (decisions: unknown[]) => ({
  data: { decisions, scoreboard: [score(30, 1), score(90, 0), score(365, 0)], min_decisions: 10, disclaimer: 'Informativo.' },
});

describe('JournalPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('calls a gain that lost to the index a miss and warns about small samples', async () => {
    vi.mocked(axios.get).mockResolvedValue(journal([decision()]));
    renderWithQuery(<JournalPage />);

    expect(await screen.findByText('Fallo')).toBeInTheDocument();
    expect(screen.getByText(/\+5\.00% contra \+10\.00% del S&P 500/)).toBeInTheDocument();
    expect(screen.getByText(/el modelo decía vender/)).toBeInTheDocument();
    const scores = within(screen.getByRole('region', { name: 'Tus aciertos' }));
    expect(scores.getByText(/Aún son pocas/)).toBeInTheDocument();
    expect(scores.getByText(/tú 0, modelo 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Borrar/ })).not.toBeInTheDocument();
  });

  it('asks for the reasons before saving and then sends the decision', async () => {
    vi.mocked(axios.get).mockResolvedValue(journal([]));
    vi.mocked(axios.post).mockResolvedValue({ data: decision() });
    renderWithQuery(<JournalPage />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Clave/), 'ZZUS');
    await user.click(screen.getByRole('button', { name: 'Guardar decisión' }));
    expect(screen.getByRole('alert')).toHaveTextContent('tu razón');
    expect(axios.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('¿Por qué?'), 'Crece.');
    await user.type(screen.getByLabelText(/cambiar de opinión/), 'Cae.');
    await user.selectOptions(screen.getByLabelText('Decisión'), 'avoid');
    await user.click(screen.getByRole('button', { name: 'Guardar decisión' }));
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/journal/decisions'), {
      ticker: 'ZZUS', action: 'avoid', thesis: 'Crece.', change_my_mind: 'Cae.', confidence_pct: 70,
    });
  });

  it('says why it is unavailable when the migration is missing', async () => {
    vi.mocked(axios.get).mockRejectedValue({ isAxiosError: true, response: { data: { detail: 'falta aplicar la migración 0024.' } } });
    renderWithQuery(<JournalPage />);
    expect(await screen.findByText(/migración 0024/)).toBeInTheDocument();
  });
});
