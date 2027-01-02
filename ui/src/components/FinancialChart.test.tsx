import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MouseEventParams, Time } from 'lightweight-charts';

interface MockChartOptions {
  grid: {
    vertLines: { visible: boolean };
    horzLines: { style: number; visible: boolean };
  };
  rightPriceScale: { borderVisible: boolean };
  timeScale: { borderVisible: boolean };
  crosshair: {
    vertLine: { labelVisible: boolean };
    horzLine: { labelVisible: boolean };
  };
}

const {
  mockCreateChart,
  mockCreateSeriesMarkers,
  mockAddSeries,
  mockFitContent,
  mockPriceScaleApplyOptions,
  mockSubscribeCrosshairMove,
  mockUnsubscribeCrosshairMove,
  mockRemove,
  mockMarkersDetach,
  capturedCrosshairHandlers,
  CANDLESTICK_TOKEN,
  AREA_TOKEN,
  HISTOGRAM_TOKEN,
} = vi.hoisted(() => {
  const captured: Array<(param: MouseEventParams<Time>) => void> = [];
  const setData = vi.fn();
  const addSeries = vi.fn(() => ({ setData }));
  const fitContent = vi.fn();
  const applyOptions = vi.fn();
  const priceScaleApplyOptions = vi.fn();
  const subscribeCrosshairMove = vi.fn((cb: (param: MouseEventParams<Time>) => void) => {
    captured.push(cb);
  });
  const unsubscribeCrosshairMove = vi.fn();
  const remove = vi.fn();
  const markersDetach = vi.fn();
  const createChart = vi.fn<
    (container: HTMLElement, options: MockChartOptions) => {
      addSeries: typeof addSeries;
      timeScale: () => { fitContent: typeof fitContent };
      priceScale: () => { applyOptions: typeof priceScaleApplyOptions };
      applyOptions: typeof applyOptions;
      subscribeCrosshairMove: typeof subscribeCrosshairMove;
      unsubscribeCrosshairMove: typeof unsubscribeCrosshairMove;
      remove: typeof remove;
    }
  >(() => ({
    addSeries,
    timeScale: () => ({ fitContent }),
    priceScale: () => ({ applyOptions: priceScaleApplyOptions }),
    applyOptions,
    subscribeCrosshairMove,
    unsubscribeCrosshairMove,
    remove,
  }));
  const createSeriesMarkers = vi.fn(() => ({ detach: markersDetach }));
  return {
    mockCreateChart: createChart,
    mockCreateSeriesMarkers: createSeriesMarkers,
    mockAddSeries: addSeries,
    mockFitContent: fitContent,
    mockPriceScaleApplyOptions: priceScaleApplyOptions,
    mockSubscribeCrosshairMove: subscribeCrosshairMove,
    mockUnsubscribeCrosshairMove: unsubscribeCrosshairMove,
    mockRemove: remove,
    mockMarkersDetach: markersDetach,
    capturedCrosshairHandlers: captured,
    CANDLESTICK_TOKEN: { type: 'Candlestick' },
    AREA_TOKEN: { type: 'Area' },
    HISTOGRAM_TOKEN: { type: 'Histogram' },
  };
});

vi.mock('lightweight-charts', () => ({
  AreaSeries: AREA_TOKEN,
  CandlestickSeries: CANDLESTICK_TOKEN,
  HistogramSeries: HISTOGRAM_TOKEN,
  ColorType: { Solid: 'solid' },
  CrosshairMode: { Normal: 0 },
  LineStyle: { Solid: 0, Dotted: 1, Dashed: 2 },
  createChart: mockCreateChart,
  createSeriesMarkers: mockCreateSeriesMarkers,
}));

import { FinancialChart, type ChartSignal, type PricePoint } from './FinancialChart.tsx';

const SAMPLE_PRICES: PricePoint[] = [
  {
    timestamp: '2026-03-09T00:00:00Z',
    open: 220,
    high: 226,
    low: 218,
    close: 224.5,
    volume: 1_250_000,
  },
  {
    // As the API sends it: midnight UTC of March 10, in Mexico's offset.
    timestamp: '2026-03-09T18:00:00-06:00',
    open: 225,
    high: 232,
    low: 223,
    close: 230.25,
    volume: 1_640_000,
  },
];

const SAMPLE_SIGNALS: ChartSignal[] = [
  { timestamp: '2026-03-08T18:00:00-06:00', action: 'BUY' },
  { timestamp: '2026-03-10T00:00:00Z', action: 'HOLD' },
];

describe('FinancialChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCrosshairHandlers.length = 0;
  });

  it('defaults to candlestick mode with volume histogram, Rosen styling, and signal markers', () => {
    render(<FinancialChart data={SAMPLE_PRICES} signals={SAMPLE_SIGNALS} />);
    // The chart library's licence asks for its notice and a link on the page.
    expect(screen.getByText(/TradingView Lightweight Charts™/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'TradingView, Inc.' })).toHaveAttribute('href', 'https://www.tradingview.com/');

    expect(screen.getByRole('button', { name: 'Velas' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Área' })).toHaveAttribute('aria-pressed', 'false');

    expect(mockCreateChart).toHaveBeenCalledTimes(1);
    const chartOptions = mockCreateChart.mock.calls[0][1];
    expect(chartOptions.grid.vertLines.visible).toBe(false);
    expect(chartOptions.grid.horzLines.style).toBe(2);
    expect(chartOptions.rightPriceScale.borderVisible).toBe(false);
    expect(chartOptions.timeScale.borderVisible).toBe(false);
    expect(chartOptions.crosshair.vertLine.labelVisible).toBe(false);
    expect(chartOptions.crosshair.horzLine.labelVisible).toBe(false);

    expect(mockAddSeries).toHaveBeenCalledWith(CANDLESTICK_TOKEN, expect.any(Object));
    expect(mockAddSeries).toHaveBeenCalledWith(HISTOGRAM_TOKEN, expect.objectContaining({ priceScaleId: 'volume' }));
    expect(mockPriceScaleApplyOptions).toHaveBeenCalledWith(
      expect.objectContaining({ scaleMargins: { top: 0.8, bottom: 0 } }),
    );
    expect(mockCreateSeriesMarkers).toHaveBeenCalledWith(
      expect.any(Object),
      expect.arrayContaining([expect.objectContaining({ time: '2026-03-09', text: 'BUY' })]),
    );
    expect(mockFitContent).toHaveBeenCalledTimes(1);
  });

  it('switches between Velas and Área modes while keeping volume and signal markers', async () => {
    const user = userEvent.setup();
    render(<FinancialChart data={SAMPLE_PRICES} signals={SAMPLE_SIGNALS} />);

    mockAddSeries.mockClear();
    mockCreateSeriesMarkers.mockClear();

    await user.click(screen.getByRole('button', { name: 'Área' }));

    expect(screen.getByRole('button', { name: 'Área' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Velas' })).toHaveAttribute('aria-pressed', 'false');
    expect(mockAddSeries).toHaveBeenCalledWith(AREA_TOKEN, expect.any(Object));
    expect(mockAddSeries).toHaveBeenCalledWith(HISTOGRAM_TOKEN, expect.objectContaining({ priceScaleId: 'volume' }));
    expect(mockCreateSeriesMarkers).toHaveBeenCalledTimes(1);

    mockAddSeries.mockClear();
    await user.click(screen.getByRole('button', { name: 'Velas' }));
    expect(mockAddSeries).toHaveBeenCalledWith(CANDLESTICK_TOKEN, expect.any(Object));
  });

  it('shows custom floating tooltip on crosshair move and cleans up on unmount', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<FinancialChart data={SAMPLE_PRICES} signals={SAMPLE_SIGNALS} />);

    expect(mockSubscribeCrosshairMove).toHaveBeenCalledTimes(1);
    const handler = capturedCrosshairHandlers[0];

    act(() => {
      handler({
        time: '2026-03-10' as Time,
        point: { x: 120, y: 100 },
        seriesData: new Map(),
      } as MouseEventParams<Time>);
    });

    const tooltip = screen.getByTestId('financial-chart-tooltip');
    expect(tooltip).toHaveTextContent('Apertura');
    expect(tooltip).toHaveTextContent('Máximo');
    expect(tooltip).toHaveTextContent('Mínimo');
    expect(tooltip).toHaveTextContent('Cierre');
    expect(tooltip).toHaveTextContent('Volumen');

    await user.click(screen.getByRole('button', { name: 'Área' }));
    expect(screen.queryByTestId('financial-chart-tooltip')).not.toBeInTheDocument();

    const areaHandler = capturedCrosshairHandlers[capturedCrosshairHandlers.length - 1];
    act(() => {
      areaHandler({
        time: '2026-03-10' as Time,
        point: { x: 120, y: 100 },
        seriesData: new Map(),
      } as MouseEventParams<Time>);
    });

    const areaTooltip = screen.getByTestId('financial-chart-tooltip');
    expect(areaTooltip).not.toHaveTextContent('Apertura');
    expect(areaTooltip).toHaveTextContent('Cierre');
    expect(areaTooltip).toHaveTextContent('Volumen');

    act(() => {
      areaHandler({ seriesData: new Map() } as MouseEventParams<Time>);
    });
    expect(screen.queryByTestId('financial-chart-tooltip')).not.toBeInTheDocument();

    unmount();
    expect(mockUnsubscribeCrosshairMove).toHaveBeenCalled();
    expect(mockMarkersDetach).toHaveBeenCalled();
    expect(mockRemove).toHaveBeenCalled();
  });
});
