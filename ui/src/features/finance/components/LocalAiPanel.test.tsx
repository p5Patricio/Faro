import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import type { FinanceCategory } from '../types.ts';
import { LocalAiPanel } from './LocalAiPanel.tsx';

vi.mock('axios', { spy: true });

const category = (id: string, name: string, kind: FinanceCategory['kind'] = 'expense'): FinanceCategory => ({ id, slug: id, name, kind, budget_bucket: null });
const categories = [category('c1', 'Transporte'), category('c2', 'Salud'), category('c3', 'Nómina', 'income')];
const ready = { ready: true, reasons: [], model: 'm' };
const serve = (state: unknown) =>
  vi.mocked(axios.get).mockImplementation(async (url) => ({
    data: String(url).includes('/spaces') ? [{ slug: 'personal', name: 'Personal' }] : state,
  }));
const show = () => renderWithQuery(<LocalAiPanel month="2026-12" categories={categories} />);

describe('LocalAiPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('explains what is missing and keeps the button off', async () => {
    serve({ pending: 3, job: null, local_ai: { ...ready, ready: false, reasons: ['Falta memoria libre.'] } });
    show();
    expect(await screen.findByText('Falta memoria libre.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clasificar con IA local' })).toBeDisabled();
  });

  it('starts only with the button and can be stopped while it runs', async () => {
    serve({ pending: 3, job: null, local_ai: ready });
    vi.mocked(axios.post).mockResolvedValue({ data: {} });
    vi.mocked(axios.delete).mockResolvedValue({ data: {} });
    show();
    const start = await screen.findByRole('button', { name: 'Clasificar con IA local' });
    expect(axios.post).not.toHaveBeenCalled();
    serve({ pending: 3, local_ai: null, job: { status: 'running', done: 15, total: 30, error: null, released: null, suggestions: [] } });
    await userEvent.click(start);
    expect(await screen.findByText('Clasificados 15 de 30.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Detener' }));
    await waitFor(() => expect(axios.delete).toHaveBeenCalled());
  });

  it('saves nothing until the user confirms, with the category they chose', async () => {
    const suggestions = [
      { merchant: 'DIDI VIAJE', kind: 'expense', count: 2, category_id: 'c1' },
      { merchant: 'RARO SA', kind: 'expense', count: 1, category_id: null },
    ];
    serve({ pending: 2, local_ai: ready, job: { status: 'done', done: 2, total: 2, error: null, released: true, suggestions } });
    vi.mocked(axios.put).mockResolvedValue({ data: { rule: {}, categorized: 2 } });
    show();
    expect(await screen.findByText('La IA terminó. La memoria ya quedó libre.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar RARO SA' })).toBeDisabled();
    expect(axios.put).not.toHaveBeenCalled();

    const select = screen.getByLabelText('Categoría sugerida para DIDI VIAJE');
    expect(within(select).queryByText('Nómina')).not.toBeInTheDocument();
    await userEvent.selectOptions(select, 'c2');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar DIDI VIAJE' }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledTimes(1));
    expect(vi.mocked(axios.put).mock.calls[0][1]).toEqual({ pattern: 'DIDI VIAJE', category_id: 'c2', kind: 'expense' });

    await userEvent.click(screen.getByRole('button', { name: 'Descartar RARO SA' }));
    expect(screen.queryByText(/RARO SA/)).not.toBeInTheDocument();
  });
});
