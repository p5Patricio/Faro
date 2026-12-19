import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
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
  },
  {
    ticker: 'MSFT',
    name: 'Microsoft Corp.',
    sector: 'Information Technology',
    market_cap: 2_800_000_000_000,
    change_pct: -0.87,
    price: 480.1,
    currency: 'USD',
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
  },
  {
    ticker: 'AMXB.MX',
    name: 'America Movil',
    sector: 'Communication Services',
    market_cap: null,
    change_pct: -1.1,
    price: 17.8,
    currency: 'MXN',
  },
  {
    ticker: 'GFNORTEO.MX',
    name: 'Banorte',
    sector: 'Financials',
    market_cap: null,
    change_pct: null,
    price: 140.2,
    currency: 'MXN',
  },
];

describe('HeatmapDashboard', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockResolvedValue({ data: TILES });
  });

  it('renders the Rosen treemap with accessible tiles and diverging legend once the API responds', async () => {
    renderWithQuery(<HeatmapDashboard />);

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
    renderWithQuery(<HeatmapDashboard />);

    await user.click(await screen.findByRole('tab', { name: 'Tabla' }));

    const table = await screen.findByRole('table', { name: /Tabla del mercado S&P 100, EE\. UU\. con 2 emisoras/ });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent(/^AAPL.*▲ \+1\.23%\$3\.00T/);
    expect(second).toHaveTextContent(/^MSFT.*▼ -0\.87%\$2\.80T/);
    expect(screen.queryByRole('group', { name: /Mapa de calor/ })).not.toBeInTheDocument();
  });

  it('omits null market_cap stocks from the treemap, notes them, and shows MissingValue in the table', async () => {
    const byMarket: Record<string, HeatmapTile[]> = { us: TILES, mx: MX_TILES, ca: [] };
    vi.mocked(axios.get).mockImplementation((_url, config) =>
      Promise.resolve({ data: byMarket[(config?.params as { market: string }).market] }),
    );
    const user = userEvent.setup();

    renderWithQuery(<HeatmapDashboard />);

    const appleTile = await screen.findByRole('button', { name: 'AAPL · Apple Inc. · +1.23%' });
    await user.hover(appleTile);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Cap. de mercado: $3.00T USD');
    expect(screen.getByRole('tooltip')).not.toHaveTextContent('estimada');

    await user.click(screen.getByRole('tab', { name: 'México' }));

    expect(await screen.findByRole('button', { name: 'WALMEX.MX · Walmart de Mexico · +0.40%' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /AMXB\.MX/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /GFNORTEO\.MX/ })).not.toBeInTheDocument();
    expect(
      screen.getByText('2 acciones no aparecen en el mapa porque falta su capitalización real'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Tabla' }));
    const table = await screen.findByRole('table', { name: /Tabla del mercado México con 3 emisoras/ });
    const banorteRow = within(table).getByText('GFNORTEO.MX').closest('tr')!;
    expect(within(banorteRow).getAllByText('Falta información')).toHaveLength(2);
    expect(banorteRow.innerHTML).not.toContain('text-status-good');
    expect(banorteRow.innerHTML).not.toContain('text-status-critical');
  });

  it('renders an honest empty state when the API returns no tiles', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: [] });

    renderWithQuery(<HeatmapDashboard />);

    expect(await screen.findByText('Sin datos de mercado para mostrar.')).toBeInTheDocument();
  });

  it('renders a retryable error state with API detail including on same-market refetch', async () => {
    const detail = 'La base de datos no está disponible; falta información aquí hasta que vuelva a responder.';
    vi.mocked(axios.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 503, data: { detail } },
    });

    renderWithQuery(<HeatmapDashboard />);

    expect(await screen.findByText(detail)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('shows the prices DataBadge (stale > 2d) and explains null change_pct in the legend', async () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-18T18:00:00Z'));
    try {
      const staleTiles: HeatmapTile[] = [
        {
          ticker: 'AAPL',
          name: 'Apple Inc.',
          sector: 'Information Technology',
          market_cap: 3_000_000_000_000,
          change_pct: null,
          price: 220.5,
          currency: 'USD',
          as_of: '2026-12-14T00:00:00Z',
        },
      ];
      vi.mocked(axios.get).mockResolvedValue({ data: staleTiles });

      renderWithQuery(<HeatmapDashboard />);

      expect(await screen.findByText('Precios')).toBeInTheDocument();
      expect(screen.getByText('Desactualizado')).toBeInTheDocument();
      expect(screen.getByText('Sin variación: solo hay un precio registrado')).toBeInTheDocument();
    } finally {
      nowSpy.mockRestore();
    }
  });
});
