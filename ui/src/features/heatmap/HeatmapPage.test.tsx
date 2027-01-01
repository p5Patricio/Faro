import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { frameConfig } from '../../test/tradingViewFrame.ts';
import { HeatmapPage } from './HeatmapPage.tsx';

vi.mock('axios');

describe('HeatmapPage', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset().mockResolvedValue({ data: [] });
  });

  it('opens the TradingView map and changes market, using BIVA for Mexico', async () => {
    const user = userEvent.setup();
    renderWithQuery(<HeatmapPage />);

    expect(frameConfig(screen.getByTitle('Mapa de calor: S&P 500'))).toMatchObject({ dataSource: 'SPX500', grouping: 'sector' });
    expect(axios.get).not.toHaveBeenCalled();

    // AllMX and BMVME silently show the S&P 500 in the widget.
    await user.click(screen.getByRole('tab', { name: 'México' }));
    expect(frameConfig(screen.getByTitle('Mapa de calor: México (FTSE BIVA)'))).toMatchObject({ dataSource: 'FTBIVA' });

    await user.click(screen.getByRole('tab', { name: 'Cripto' }));
    expect((screen.getByTitle('Mapa de calor: Criptomonedas') as HTMLIFrameElement).src).toContain('/crypto-coins-heatmap/');
  });

  it('keeps the map and table built with Faro data', async () => {
    const user = userEvent.setup();
    renderWithQuery(<HeatmapPage />);
    await user.click(screen.getByRole('tab', { name: 'Datos de Faro' }));
    expect(await screen.findByRole('tab', { name: 'Tabla' })).toBeInTheDocument();
    expect(screen.queryByTitle(/^Mapa de calor:/)).not.toBeInTheDocument();
  });
});
