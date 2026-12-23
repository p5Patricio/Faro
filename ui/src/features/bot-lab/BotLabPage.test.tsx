import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { BotLabPage } from './BotLabPage.tsx';

vi.mock('axios');

const broker = (key: string, label: string, yearly: number, pct: number) => ({
  broker: key, label, has_api: key !== 'gbm', fees: 'Tarifa', residents: 'Residentes', sources: [`https://example.com/${key}`],
  yearly_cents: yearly, pct,
});
const costs = {
  items: [broker('gbm', 'GBM', 17_400, 0.29), broker('alpaca', 'Alpaca', 90_000, 1.5)],
  fx: '20', fx_date: '2026-12-21', verified_on: '2026-12-22', note: 'Nota.',
};
const metrics = (final: number, total: number) => ({
  final_cents: final, return_pct: total, yearly_return_pct: null, max_drawdown_pct: -12.5, trades: 8, costs_cents: 57_000, costs_pct: 0.57,
});
const result = {
  from: '2026-01-02', to: '2026-12-21', bot: metrics(11_000_000, 10), hold: metrics(12_500_000, 25),
  halves: [{ from: '2026-01-02', to: '2026-06-30', bot_pct: 6, hold_pct: 5, won: true }, { from: '2026-06-30', to: '2026-12-21', bot_pct: 3.77, hold_pct: 19.05, won: false }],
  brokers: [{ broker: 'gbm', label: 'GBM', final_cents: 11_000_000, return_pct: 10, costs_cents: 57_000 }],
  verdict: 'lost',
  series: [{ date: '2026-01-02', bot_cents: 10_000_000, hold_cents: 10_000_000 }, { date: '2026-12-21', bot_cents: 11_000_000, hold_cents: 12_500_000 }],
  recent_trades: [{ date: '2026-12-01', ticker: 'ZZUS', side: 'sell', amount_cents: 1_000_000, cost_cents: 2_900 }],
  disclaimer: 'Simulación informativa.',
};

describe('BotLabPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(axios.get).mockResolvedValue({ data: costs });
  });

  it('marks the cheapest broker for the given purchases', async () => {
    renderWithQuery(<BotLabPage />);
    const cheapest = (await screen.findByText('Más barato')).closest('tr')!;
    expect(within(cheapest).getByText('$174.00')).toBeInTheDocument();
    expect(cheapest).toHaveTextContent('GBM');
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/bot-lab/costs'), {
      params: { amount_cents: 500_000, purchases: 12, market: 'us' },
    });
  });

  it('runs the bot and says plainly that holding won', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: result });
    renderWithQuery(<BotLabPage />);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText(/Claves separadas/));
    await user.type(screen.getByLabelText(/Claves separadas/), 'zzus, zztwo');
    await user.click(screen.getByRole('button', { name: 'Simular' }));

    expect(await screen.findByRole('status')).toHaveTextContent('No le ganó a comprar y mantener');
    expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/bot-lab/run'), {
      tickers: ['ZZUS', 'ZZTWO'], strategy: 'trend', broker: 'gbm', capital_cents: 10_000_000, start: '2021-01-01', frequency: 'monthly',
    });
    expect(screen.getAllByText('+10.00%')).toHaveLength(2); // tile hint without a yearly figure, and the broker table
    expect(screen.getByText('+25.00%')).toBeInTheDocument();
    expect(screen.getByText('Simulación informativa.')).toBeInTheDocument();
    expect(screen.getByText(/^Resultado del .*2026 al .*2026$/)).toBeInTheDocument();
  });

  it('fills the tickers from an example', async () => {
    renderWithQuery(<BotLabPage />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'FIBRAS' }));
    expect((screen.getByLabelText(/Claves separadas/) as HTMLInputElement).value).toMatch(/^FUNO11\.MX, /);
  });

  it('shows why the server refused a run', async () => {
    vi.mocked(axios.post).mockRejectedValue({ isAxiosError: true, response: { data: { detail: 'No hay precios guardados de ZZUS.' } } });
    renderWithQuery(<BotLabPage />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Simular' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay precios guardados de ZZUS.');
  });
});
