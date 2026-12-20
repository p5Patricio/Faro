import { act, fireEvent, screen } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/ui/Toast.tsx';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import { TransactionsPanel } from './TransactionsPanel.tsx';
import type { FinanceCategory, FinanceTransaction } from '../types.ts';

vi.mock('axios');

const TRANSACTION: FinanceTransaction = {
  id: 'tx-1',
  client_id: 'client-1',
  account_id: 'acc-1',
  category_id: null,
  kind: 'expense',
  amount_cents: 12500,
  currency: 'MXN',
  occurred_at: '2026-09-10T18:00:00.000Z',
  merchant: 'Cafe',
  notes: null,
  source: 'ui',
} as FinanceTransaction;

const ROW_LABEL = 'Eliminar movimiento Cafe';

function renderPanel(onChanged = vi.fn()) {
  renderWithQuery(
    <ToastProvider>
      <TransactionsPanel transactions={[TRANSACTION]} categories={[]} accounts={[]} onChanged={onChanged} />
    </ToastProvider>,
  );
  return onChanged;
}

const toastExpires = () => act(async () => void vi.advanceTimersByTime(6000));

describe('TransactionsPanel delete', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(axios.put).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('removes the row at once and sends the delete only after the undo toast expires', async () => {
    vi.mocked(axios.put).mockResolvedValue({ data: TRANSACTION });
    const onChanged = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: ROW_LABEL }));

    expect(screen.queryByRole('button', { name: ROW_LABEL })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Eliminado');
    expect(axios.put).not.toHaveBeenCalled();

    await toastExpires();

    expect(axios.put).toHaveBeenCalledWith(
      expect.stringContaining('/finance/transactions'),
      expect.objectContaining({ client_id: 'client-1', deleted_at: expect.any(String) }),
      { params: { space: 'personal' } },
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('restores the row and never sends the delete when the user presses Deshacer', async () => {
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: ROW_LABEL }));
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await toastExpires();

    expect(screen.getByRole('button', { name: ROW_LABEL })).toBeInTheDocument();
    expect(axios.put).not.toHaveBeenCalled();
  });

  it('restores the row and shows the server detail when the delete fails', async () => {
    vi.mocked(axios.put).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { detail: 'El movimiento ya está conciliado.' } },
    });
    const onChanged = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: ROW_LABEL }));
    await toastExpires();

    expect(screen.getByRole('alert')).toHaveTextContent('El movimiento ya está conciliado.');
    expect(screen.getByRole('button', { name: ROW_LABEL })).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('TransactionsPanel categorize', () => {
  it('saves a quick category and applies it to similar movements through the rule endpoint', async () => {
    vi.mocked(axios.put).mockReset();
    vi.mocked(axios.put).mockImplementation((url: string) =>
      Promise.resolve({ data: url.includes('category-rules') ? { rule: {}, categorized: 4 } : TRANSACTION }),
    );
    const categories = [{ id: 'cat-1', slug: 'cafe', name: 'Cafeterías', kind: 'expense', budget_bucket: 'deseo' }] as FinanceCategory[];
    renderWithQuery(
      <ToastProvider>
        <TransactionsPanel transactions={[TRANSACTION]} categories={categories} accounts={[]} onChanged={vi.fn()} />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByLabelText('Categoría de Cafe'), { target: { value: 'cat-1' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Aplicar a movimientos parecidos' }));

    expect(await screen.findByText('Se ordenaron 4 movimientos parecidos.')).toBeInTheDocument();
    const ruleCall = vi.mocked(axios.put).mock.calls.find(([url]) => String(url).includes('category-rules'));
    expect(ruleCall?.[1]).toEqual({ pattern: 'Cafe', category_id: 'cat-1', kind: 'expense' });
  });
});
