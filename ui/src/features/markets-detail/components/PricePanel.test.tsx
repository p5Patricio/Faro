import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { frameConfig } from '../../../test/tradingViewFrame.ts';
import { tradingViewSymbol } from '../tradingViewSymbol.ts';
import { PricePanel } from './PricePanel.tsx';

vi.mock('../../../components/FinancialChart', () => ({ FinancialChart: () => <div>Velas de Faro</div> }));

const PRICES = [{ timestamp: '2026-12-31', open: 1, high: 2, low: 1, close: 2, volume: 10 }];

describe('PricePanel', () => {
  it('shows the Faro chart first and the TradingView chart of the same asset on request', async () => {
    const user = userEvent.setup();
    render(<PricePanel prices={PRICES} ticker="BRK-B" signals={[]} onRetry={vi.fn()} />);
    expect(await screen.findByText('Velas de Faro')).toBeInTheDocument();
    expect(screen.queryByTitle(/TradingView/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'TradingView' }));
    expect(frameConfig(screen.getByTitle('Gráfica de BRK-B en TradingView'))).toMatchObject({ symbol: 'NYSE:BRK.B', interval: 'D' });
    expect(screen.queryByText('Velas de Faro')).not.toBeInTheDocument();
  });

  it.each([
    ['AAPL', 'NASDAQ:AAPL'],
    ['GM', 'NASDAQ:GM'],
    ['JPM', 'NYSE:JPM'],
    ['BTC-USD', 'BINANCE:BTCUSDT'],
  ])('maps %s to %s', (ticker, symbol) => {
    expect(tradingViewSymbol(ticker)).toBe(symbol);
  });
});
