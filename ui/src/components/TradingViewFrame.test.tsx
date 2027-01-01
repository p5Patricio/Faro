import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { applyTheme } from '../lib/theme.ts';
import { frameConfig } from '../test/tradingViewFrame.ts';
import { TradingViewFrame } from './TradingViewFrame.tsx';

const frame = () => screen.getByTitle('Gráfica de prueba') as HTMLIFrameElement;

describe('TradingViewFrame', () => {
  it('loads TradingView in an isolated frame, in Spanish, with its settings and visible attribution', () => {
    applyTheme('dark');
    const { container } = render(
      <TradingViewFrame widget="stock-heatmap" title="Gráfica de prueba" settings={{ dataSource: 'SPX500' }} className="h-96" />,
    );

    const url = new URL(frame().src);
    expect(url.origin).toBe('https://www.tradingview-widget.com');
    expect(url.pathname).toBe('/embed-widget/stock-heatmap/');
    expect(url.searchParams.get('locale')).toBe('es');
    expect(frameConfig(frame())).toMatchObject({ dataSource: 'SPX500', colorTheme: 'dark' });
    // Another origin plus the sandbox: it can neither read Faro nor navigate it away.
    expect(frame().getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    expect(frame().getAttribute('referrerpolicy')).toBe('origin');
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByRole('link', { name: 'TradingView' })).toHaveAttribute('href', 'https://es.tradingview.com/');
  });

  it('follows the app theme', async () => {
    applyTheme('dark');
    render(<TradingViewFrame widget="events" title="Gráfica de prueba" settings={{}} className="h-96" />);
    await act(async () => applyTheme('light'));
    expect(frameConfig(frame())).toMatchObject({ colorTheme: 'light', theme: 'light' });
  });

  it('sends the symbol in the query, where the single-symbol widgets read it', () => {
    render(<TradingViewFrame widget="advanced-chart" title="Gráfica de prueba" symbol="NYSE:BRK.B" settings={{}} className="h-96" />);
    expect(new URL(frame().src).searchParams.get('symbol')).toBe('NYSE:BRK.B');
  });
});
