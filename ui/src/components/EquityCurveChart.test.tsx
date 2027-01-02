import { act, render, screen } from '@testing-library/react';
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
  mockSetData,
  mockFitContent,
  mockSubscribeCrosshairMove,
  mockUnsubscribeCrosshairMove,
  mockRemove,
  mockMarkersDetach,
  capturedCrosshairHandlers,
  AREA_TOKEN,
} = vi.hoisted(() => {
  const captured: Array<(param: MouseEventParams<Time>) => void> = [];
  const setData = vi.fn();
  const addSeries = vi.fn(() => ({ setData }));
  const fitContent = vi.fn();
  const applyOptions = vi.fn();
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
      applyOptions: typeof applyOptions;
      subscribeCrosshairMove: typeof subscribeCrosshairMove;
      unsubscribeCrosshairMove: typeof unsubscribeCrosshairMove;
      remove: typeof remove;
    }
  >(() => ({
    addSeries,
    timeScale: () => ({ fitContent }),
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
    mockSetData: setData,
    mockFitContent: fitContent,
    mockSubscribeCrosshairMove: subscribeCrosshairMove,
    mockUnsubscribeCrosshairMove: unsubscribeCrosshairMove,
    mockRemove: remove,
    mockMarkersDetach: markersDetach,
    capturedCrosshairHandlers: captured,
    AREA_TOKEN: { type: 'Area' },
  };
});

vi.mock('lightweight-charts', () => ({
  AreaSeries: AREA_TOKEN,
  ColorType: { Solid: 'solid' },
  CrosshairMode: { Normal: 0 },
  LineStyle: { Solid: 0, Dotted: 1, Dashed: 2 },
  createChart: mockCreateChart,
  createSeriesMarkers: mockCreateSeriesMarkers,
}));

import { EquityCurveChart, type EquityCurvePoint } from './EquityCurveChart.tsx';

const SAMPLE_EQUITY: EquityCurvePoint[] = [
  { timestamp: '2026-02-28T18:00:00-06:00', action: 'BUY', equity: 10000, exposure_delta: 0.1 },
  { timestamp: '2026-03-01T18:00:00-06:00', action: 'HOLD', equity: 9500, exposure_delta: 0 },
];

describe('EquityCurveChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedCrosshairHandlers.length = 0;
  });

  it('renders empty state when data has no valid equity points', () => {
    render(<EquityCurveChart data={[]} />);
    expect(screen.getByText('Sin datos para mostrar la evolución de la cuenta')).toBeInTheDocument();
    expect(mockCreateChart).not.toHaveBeenCalled();
  });

  it('applies Rosen-like styling, shows equity and drawdown in tooltip, and cleans up on unmount', () => {
    const { unmount } = render(<EquityCurveChart data={SAMPLE_EQUITY} />);
    // The chart library's licence asks for its notice and a link on the page.
    expect(screen.getByText(/TradingView Lightweight Charts™/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'TradingView, Inc.' })).toHaveAttribute('href', 'https://www.tradingview.com/');

    expect(mockCreateChart).toHaveBeenCalledTimes(1);
    const chartOptions = mockCreateChart.mock.calls[0][1];
    expect(chartOptions.grid.vertLines.visible).toBe(false);
    expect(chartOptions.grid.horzLines.style).toBe(2);
    expect(chartOptions.rightPriceScale.borderVisible).toBe(false);
    expect(chartOptions.timeScale.borderVisible).toBe(false);
    expect(chartOptions.crosshair.vertLine.labelVisible).toBe(false);
    expect(chartOptions.crosshair.horzLine.labelVisible).toBe(false);

    expect(mockAddSeries).toHaveBeenCalledWith(AREA_TOKEN, expect.any(Object));
    expect(mockSetData).toHaveBeenCalledTimes(1);
    expect(mockCreateSeriesMarkers).toHaveBeenCalledTimes(1);
    expect(mockFitContent).toHaveBeenCalledTimes(1);
    expect(mockSubscribeCrosshairMove).toHaveBeenCalledTimes(1);

    const handler = capturedCrosshairHandlers[0];
    const secondTs = Math.floor(new Date('2026-03-01T18:00:00-06:00').getTime() / 1000) as Time;

    act(() => {
      handler({
        time: secondTs,
        point: { x: 140, y: 90 },
        seriesData: new Map(),
      } as MouseEventParams<Time>);
    });

    const tooltip = screen.getByTestId('equity-chart-tooltip');
    expect(tooltip).toHaveTextContent('2 mar 2026');
    expect(tooltip).toHaveTextContent('Valor de la cuenta');
    expect(tooltip).toHaveTextContent('Caída desde el máximo');
    expect(tooltip).toHaveTextContent('-5.00%');

    act(() => {
      handler({ seriesData: new Map() } as MouseEventParams<Time>);
    });
    expect(screen.queryByTestId('equity-chart-tooltip')).not.toBeInTheDocument();

    unmount();
    expect(mockUnsubscribeCrosshairMove).toHaveBeenCalled();
    expect(mockMarkersDetach).toHaveBeenCalled();
    expect(mockRemove).toHaveBeenCalled();
  });
});
