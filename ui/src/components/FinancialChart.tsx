import { useEffect, useMemo, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { hexToRgba, readCssColor, useDocumentTheme } from '../lib/theme.ts';

export interface PricePoint {
  timestamp: string;
  open?: number | string;
  high?: number | string;
  low?: number | string;
  close: number | string;
  volume?: number | string;
}

export interface ChartSignal {
  timestamp?: string;
  action: string;
}

interface ChartProps {
  data: PricePoint[];
  /** BUY / SELL decisions to overlay as markers (HOLD is ignored). */
  signals?: ChartSignal[];
  colors?: {
    backgroundColor?: string;
    lineColor?: string;
    textColor?: string;
    areaTopColor?: string;
    areaBottomColor?: string;
  };
}

export function FinancialChart({
  data,
  signals = [],
  colors,
}: ChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useDocumentTheme();

  const palette = useMemo(() => {
    const isLight = theme === 'light';
    const backgroundColor =
      colors?.backgroundColor ?? readCssColor('--color-surface', isLight ? '#ffffff' : '#111b34');
    const lineColor = colors?.lineColor ?? readCssColor('--color-beam', isLight ? '#8f5b00' : '#f2b33a');
    const textColor =
      colors?.textColor ?? readCssColor('--color-ink-secondary', isLight ? '#3b4966' : '#aab3cf');
    const hairline = readCssColor('--color-hairline', isLight ? '#c7d2e5' : '#2b3d68');
    const goodColor = readCssColor('--color-status-good', isLight ? '#157a44' : '#35b06a');
    const criticalColor = readCssColor('--color-status-critical', isLight ? '#c22d34' : '#e0575a');
    return {
      backgroundColor,
      lineColor,
      textColor,
      areaTopColor: colors?.areaTopColor ?? hexToRgba(lineColor, 0.24),
      areaBottomColor: colors?.areaBottomColor ?? hexToRgba(lineColor, 0.02),
      gridColor: hexToRgba(hairline, isLight ? 0.45 : 0.28),
      borderColor: hexToRgba(hairline, 0.6),
      goodColor,
      criticalColor,
    };
  }, [theme, colors]);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: palette.backgroundColor },
        textColor: palette.textColor,
      },
      grid: {
        vertLines: { color: palette.gridColor },
        horzLines: { color: palette.gridColor },
      },
      rightPriceScale: {
        borderColor: palette.borderColor,
      },
      timeScale: {
        borderColor: palette.borderColor,
      },
      width: chartContainerRef.current.clientWidth,
      height: 420,
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: palette.lineColor,
      topColor: palette.areaTopColor,
      bottomColor: palette.areaBottomColor,
    });

    const formattedData = data
      .map((item) => ({
        time: item.timestamp.split('T')[0],
        value: Number(item.close),
      }))
      .filter((item) => Number.isFinite(item.value))
      .sort((a, b) => a.time.localeCompare(b.time));

    series.setData(formattedData);

    const markers: SeriesMarker<Time>[] = signals
      .filter((s) => s.timestamp && (s.action === 'BUY' || s.action === 'SELL'))
      .map((s) => {
        const sell = s.action === 'SELL';
        return {
          time: (s.timestamp as string).split('T')[0] as Time,
          position: sell ? 'aboveBar' : 'belowBar',
          color: sell ? palette.criticalColor : palette.goodColor,
          shape: sell ? 'arrowDown' : 'arrowUp',
          text: s.action,
        } satisfies SeriesMarker<Time>;
      })
      .sort((a, b) => String(a.time).localeCompare(String(b.time)));
    if (markers.length > 0) createSeriesMarkers(series, markers);

    chart.timeScale().fitContent();
    chartRef.current = chart;

    const handleResize = () => {
      if (!chartContainerRef.current) return;
      chartRef.current?.applyOptions({ width: chartContainerRef.current.clientWidth });
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [data, signals, palette]);

  return <div ref={chartContainerRef} className="h-[420px] w-full" />;
}
