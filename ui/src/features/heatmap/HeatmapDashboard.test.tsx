import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { HeatmapDashboard } from './HeatmapDashboard.tsx';
import type { HeatmapTile } from './types.ts';

vi.mock('axios');

const TILES: HeatmapTile[] = [
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    sector: 'Information Technology',
    market_cap: 3_000_000_000_000,
    change_pct: 1.23,
    price: 220.5,
    currency: 'USD',
    market_cap_estimated: false,
  },
  {
    ticker: 'MSFT',
    name: 'Microsoft Corp.',
    sector: 'Information Technology',
    market_cap: 2_800_000_000_000,
    change_pct: -0.87,
    price: 480.1,
    currency: 'USD',
    market_cap_estimated: false,
  },
];

const MX_TILES: HeatmapTile[] = [
  {
    ticker: 'WALMEX.MX',
    name: 'Walmart de Mexico',
    sector: 'Consumer Staples',
    market_cap: 900_000_000_000,
    change_pct: 0.4,
    price: 55.25,
    currency: 'MXN',
    market_cap_estimated: false,
  },
  {
    ticker: 'AMXB.MX',
    name: 'America Movil',
    sector: 'Communication Services',
    market_cap: 800_000_000_000,
    change_pct: -1.1,
    price: 17.8,
    currency: 'MXN',
    market_cap_estimated: true,
  },
];

describe('HeatmapDashboard', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockResolvedValue({ data: TILES });
  });

  it('renders the Rosen treemap with accessible tiles and diverging legend once the API responds', async () => {
    render(<HeatmapDashboard />);

    expect(
      await screen.findByRole('group', { name: /Mapa de calor del mercado S&P 100, EE\. UU\. con 2 emisoras/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'AAPL · Apple Inc. · +1.23%' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'MSFT · Microsoft Corp. · -0.87%' })).toBeInTheDocument();
    expect(screen.getByText('AAPL')).toBeInTheDocument();
    expect(screen.getByText('▲ +1.23%')).toBeInTheDocument();
    expect(screen.getByText('▼ -0.87%')).toBeInTheDocument();
    // The sector is named twice: in its on-map header and in the always-visible summary.
    expect(screen.getAllByText('Information Technology')).toHaveLength(2);
    expect(within(screen.getByRole('list', { name: 'Resumen por sector' })).getByText('▲ +0.22%')).toBeInTheDocument();
    expect(screen.getByText('2 tickers')).toBeInTheDocument();
    expect(screen.getByText('-6%')).toBeInTheDocument();
    expect(screen.getByText('+6%')).toBeInTheDocument();
  });

  it('offers the same data as a table sorted by market cap, as the keyboard and screen-reader path', async () => {
    const user = userEvent.setup();
    render(<HeatmapDashboard />);

    await user.click(await screen.findByRole('tab', { name: 'Tabla' }));

    const table = await screen.findByRole('table', { name: /Tabla del mercado S&P 100, EE\. UU\. con 2 emisoras/ });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent(/^AAPL.*▲ \+1\.23%\$3\.00T/);
    expect(second).toHaveTextContent(/^MSFT.*▼ -0\.87%\$2\.80T/);
    expect(screen.queryByRole('group', { name: /Mapa de calor/ })).not.toBeInTheDocument();
  });

  it('requests the selected market and labels currency and estimated caps per tile on hover', async () => {
    const CA_TILES: HeatmapTile[] = [{ ...MX_TILES[1], ticker: 'RY.TO', currency: 'CAD' }];
    const byMarket: Record<string, HeatmapTile[]> = { us: TILES, mx: MX_TILES, ca: CA_TILES };
    vi.mocked(axios.get).mockImplementation((_url, config) =>
      Promise.resolve({ data: byMarket[(config?.params as { market: string }).market] }),
    );
    const user = userEvent.setup();

    render(<HeatmapDashboard />);

    const appleTile = await screen.findByRole('button', { name: 'AAPL · Apple Inc. · +1.23%' });
    expect(vi.mocked(axios.get)).toHaveBeenLastCalledWith(expect.stringContaining('/heatmap'), {
      params: { market: 'us' },
    });

    await user.hover(appleTile);
    const appleTooltip = screen.getByRole('tooltip');
    expect(appleTooltip).toHaveTextContent('Precio: $220.50 USD');
    // Real values carry no "estimada" label, and no note is shown above the map.
    expect(appleTooltip).toHaveTextContent('Cap. de mercado: $3.00T USD');
    expect(appleTooltip).not.toHaveTextContent('estimada');
    expect(screen.queryByText(/Capitalización estimada/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'México' }));

    const walmexTile = await screen.findByRole('button', { name: 'WALMEX.MX · Walmart de Mexico · +0.40%' });
    expect(vi.mocked(axios.get)).toHaveBeenLastCalledWith(expect.stringContaining('/heatmap'), {
      params: { market: 'mx' },
    });

    // Mixed market: only the estimated tile is labelled, and the all-estimated note stays hidden.
    await user.hover(walmexTile);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Precio: $55.25 MXN');
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('estimada');

    await user.hover(screen.getByRole('button', { name: 'AMXB.MX · America Movil · -1.10%' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Cap. de mercado (estimada): $800.0B MXN');
    expect(screen.queryByText(/Capitalización estimada/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Canadá' }));

    // Every tile estimated: tooltip says CAD and one short note sits above the map.
    const ryTile = await screen.findByRole('button', { name: 'RY.TO · America Movil · -1.10%' });
    await user.hover(ryTile);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Precio: $17.80 CAD');
    expect(
      screen.getByText('Capitalización estimada: aún no hay datos reales para este mercado.'),
    ).toBeInTheDocument();
  });

  it('renders an honest empty state when the API returns no tiles', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: [] });

    render(<HeatmapDashboard />);

    expect(await screen.findByText('Sin datos de mercado para mostrar.')).toBeInTheDocument();
  });

  it('renders a retryable error state when the request fails', async () => {
    vi.mocked(axios.get).mockRejectedValue(new Error('network down'));

    render(<HeatmapDashboard />);

    expect(await screen.findByText('No se pudo cargar el mapa de mercado.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
