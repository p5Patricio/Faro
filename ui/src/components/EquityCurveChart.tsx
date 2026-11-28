import { useEffect, useMemo, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type SeriesMarker,
  type UTCTimestamp,
} from 'lightweight-charts';
import { hexToRgba, readCssColor, useDocumentTheme } from '../lib/theme.ts';

export interface EquityCurvePoint {
  timestamp?: string;
  action?: string;
  equity?: number | null;
  exposure_delta?: number | null;
}

interface EquityCurveChartProps {
  data: EquityCurvePoint[];
  height?: number;
}

export function EquityCurveChart({ data, height = 260 }: EquityCurveChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useDocumentTheme();

  const palette = useMemo(() => {
    const isLight = theme === 'light';
    const backgroundColor = readCssColor('--color-surface', isLight ? '#ffffff' : '#111b34');
    const textColor = readCssColor('--color-ink-secondary', isLight ? '#3b4966' : '#aab3cf');
    const lineColor = readCssColor('--color-cobalt', isLight ? '#2453cc' : '#4472e6');
    const hairline = readCssColor('--color-hairline', isLight ? '#c7d2e5' : '#2b3d68');
    const goodColor = readCssColor('--color-status-good', isLight ? '#157a44' : '#35b06a');
    const criticalColor = readCssColor('--color-status-critical', isLight ? '#c22d34' : '#e0575a');
    return {
      backgroundColor,
      textColor,
      lineColor,
      topColor: hexToRgba(lineColor, 0.26),
      bottomColor: hexToRgba(lineColor, 0.02),
      gridColor: hexToRgba(hairline, isLight ? 0.45 : 0.28),
      borderColor: hexToRgba(hairline, 0.6),
      goodColor,
      criticalColor,
    };
  }, [theme]);

  const chartData = useMemo(
    () =>
      data
        .map((row) => {
          const time = toUtcTimestamp(row.timestamp);
          const value = Number(row.equity);
          if (!time || !Number.isFinite(value)) return null;
          return { time, value };
        })
        .filter((row): row is { time: UTCTimestamp; value: number } => row !== null)
        .sort((a, b) => a.time - b.time),
    [data],
  );

  const markers = useMemo<SeriesMarker<UTCTimestamp>[]>(
    () =>
      data
        .reduce<SeriesMarker<UTCTimestamp>[]>((items, row) => {
          const time = toUtcTimestamp(row.timestamp);
          const value = Number(row.equity);
          const action = row.action ?? 'HOLD';
          const changedExposure = Math.abs(Number(row.exposure_delta ?? 0)) > 0;
          if (!time || !Number.isFinite(value) || !changedExposure) return items;

          items.push({
            time,
            position: action === 'SELL' ? 'aboveBar' : 'belowBar',
            color: action === 'SELL' ? palette.criticalColor : palette.goodColor,
            shape: action === 'SELL' ? 'arrowDown' : 'arrowUp',
            text: action,
            size: 1.1,
          });
          return items;
        }, [])
        .sort((a, b) => a.time - b.time),
    [data, palette.criticalColor, palette.goodColor],
  );

  useEffect(() => {
    if (!chartContainerRef.current || chartData.length === 0) return;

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
        timeVisible: true,
      },
      width: chartContainerRef.current.clientWidth,
      height,
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: palette.lineColor,
      topColor: palette.topColor,
      bottomColor: palette.bottomColor,
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.01,
      },
    });

    series.setData(chartData);
    createSeriesMarkers(series, markers);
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
      chartRef.current = null;
    };
  }, [chartData, height, markers, palette]);

  if (chartData.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-hairline/70 text-sm text-ink-muted"
        style={{ height }}
      >
        Sin curva de equity
      </div>
    );
  }

  return <div ref={chartContainerRef} className="w-full" style={{ height }} />;
}

function toUtcTimestamp(value?: string): UTCTimestamp | null {
  if (!value) return null;
  const milliseconds = new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) return null;
  return Math.floor(milliseconds / 1000) as UTCTimestamp;
}
