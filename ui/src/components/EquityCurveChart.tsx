import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { actionLabel } from '../lib/actionLabel.ts';
import { cn } from '../lib/cn.ts';
import { LightweightChartsCredit } from './LightweightChartsCredit.tsx';
import { hexToRgba, readCssColor, useDocumentTheme } from '../lib/theme.ts';

export interface EquityCurvePoint {
  timestamp?: string;
  action?: string;
  equity?: number | null;
  exposure_delta?: number | null;
  drawdown?: number | null;
}

interface EquityCurveChartProps {
  data: EquityCurvePoint[];
  height?: number;
}

interface NormalizedEquityPoint {
  time: UTCTimestamp;
  timestamp: string;
  value: number;
  drawdown: number | null;
  action: string | null;
}

interface HoverState {
  time: number;
  x: number;
  y: number;
  containerWidth: number;
  containerHeight: number;
}

const FALLBACK_FONT =
  "'Archivo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const TOOLTIP_WIDTH = 188;
const TOOLTIP_HEIGHT = 96;
const TOOLTIP_MARGIN = 10;
const TOOLTIP_OFFSET = 14;

export function EquityCurveChart({ data, height = 260 }: EquityCurveChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useDocumentTheme();
  const [hover, setHover] = useState<HoverState | null>(null);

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
      fontFamily: readAppFontFamily(),
      lineColor,
      topColor: hexToRgba(lineColor, isLight ? 0.22 : 0.26),
      bottomColor: hexToRgba(lineColor, 0.01),
      gridColor: hexToRgba(hairline, isLight ? 0.42 : 0.26),
      crosshairColor: hexToRgba(hairline, isLight ? 0.85 : 0.7),
      goodColor,
      criticalColor,
    };
  }, [theme]);

  const normalizedData = useMemo<NormalizedEquityPoint[]>(() => {
    const byTime = new Map<
      number,
      { time: UTCTimestamp; timestamp: string; value: number; rawDrawdown: number | null; action: string | null }
    >();
    for (const row of data) {
      const time = toUtcTimestamp(row.timestamp);
      const value = Number(row.equity);
      if (!time || !Number.isFinite(value)) continue;
      const rawDrawdown =
        row.drawdown !== null && row.drawdown !== undefined && Number.isFinite(Number(row.drawdown))
          ? Number(row.drawdown)
          : null;
      const changedExposure = Math.abs(Number(row.exposure_delta ?? 0)) > 0;
      const action =
        changedExposure && (row.action === 'BUY' || row.action === 'SELL') ? row.action : null;

      byTime.set(time, {
        time,
        timestamp: row.timestamp as string,
        value,
        rawDrawdown,
        action,
      });
    }

    const sorted = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    const result: NormalizedEquityPoint[] = [];
    let peak = -Infinity;
    for (const item of sorted) {
      if (item.value > peak) peak = item.value;
      const computedDrawdown = peak > 0 ? (item.value - peak) / peak : null;
      result.push({
        time: item.time,
        timestamp: item.timestamp,
        value: item.value,
        drawdown: item.rawDrawdown ?? computedDrawdown,
        action: item.action,
      });
    }
    return result;
  }, [data]);

  const pointByTime = useMemo(() => {
    const map = new Map<number, NormalizedEquityPoint>();
    for (const point of normalizedData) {
      map.set(point.time, point);
    }
    return map;
  }, [normalizedData]);

  const chartData = useMemo(
    () => normalizedData.map((row) => ({ time: row.time, value: row.value })),
    [normalizedData],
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
    const container = chartContainerRef.current;
    if (!container || chartData.length === 0) return;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: palette.backgroundColor },
        textColor: palette.textColor,
        fontFamily: palette.fontFamily,
        fontSize: 11,
        attributionLogo: false, // LightweightChartsCredit gives the link instead.
      },
      grid: {
        vertLines: { visible: false },
        horzLines: {
          color: palette.gridColor,
          style: LineStyle.Dashed,
          visible: true,
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.12, bottom: 0.1 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: palette.crosshairColor,
          width: 1,
          style: LineStyle.Dashed,
          labelVisible: false,
        },
        horzLine: {
          color: palette.crosshairColor,
          width: 1,
          style: LineStyle.Dashed,
          labelVisible: false,
        },
      },
      handleScroll: true,
      handleScale: true,
      width: container.clientWidth || 640,
      height,
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: palette.lineColor,
      topColor: palette.topColor,
      bottomColor: palette.bottomColor,
      lineWidth: 2,
      priceLineVisible: false,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.01,
      },
    });

    series.setData(chartData);
    const markersPlugin = markers.length > 0 ? createSeriesMarkers(series, markers) : null;

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.time || !param.point || typeof param.time !== 'number') {
        setHover(null);
        return;
      }
      const width = container.clientWidth || 640;
      const currentHeight = container.clientHeight || height;
      if (
        param.point.x < 0 ||
        param.point.y < 0 ||
        param.point.x > width ||
        param.point.y > currentHeight
      ) {
        setHover(null);
        return;
      }
      if (!pointByTime.has(param.time)) {
        setHover(null);
        return;
      }
      setHover({
        time: param.time,
        x: param.point.x,
        y: param.point.y,
        containerWidth: width,
        containerHeight: currentHeight,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.timeScale().fitContent();
    chartRef.current = chart;

    const handleResize = () => {
      if (!chartContainerRef.current) return;
      const nextWidth = chartContainerRef.current.clientWidth;
      if (nextWidth > 0) {
        chartRef.current?.applyOptions({ width: nextWidth });
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      if (markersPlugin && typeof markersPlugin.detach === 'function') {
        markersPlugin.detach();
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [chartData, height, markers, palette, pointByTime]);

  if (chartData.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-hairline/70 bg-surface p-4 text-sm text-ink-muted"
        style={{ height }}
      >
        Sin datos para mostrar la evolución de la cuenta
      </div>
    );
  }

  const hoveredPoint = hover ? (pointByTime.get(hover.time) ?? null) : null;
  const tooltipPos = hover
    ? computeTooltipPosition(
        hover.x,
        hover.y,
        hover.containerWidth,
        hover.containerHeight,
        TOOLTIP_WIDTH,
        TOOLTIP_HEIGHT,
      )
    : null;

  return (
    <div className="rounded-xl border border-hairline/60 bg-surface p-3 sm:p-4">
      <div className="relative w-full" style={{ height }}>
        <div ref={chartContainerRef} className="h-full w-full" />

        {hoveredPoint && tooltipPos ? (
          <div
            role="status"
            data-testid="equity-chart-tooltip"
            className="pointer-events-none absolute z-20 min-w-[176px] rounded-lg border border-hairline bg-surface/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm tabular-nums"
            style={{ left: tooltipPos.left, top: tooltipPos.top }}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-ink-muted">
                {formatDateTimeEsMx(hoveredPoint.timestamp)}
              </p>
              {hoveredPoint.action ? (
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                    hoveredPoint.action === 'BUY'
                      ? 'bg-status-good/15 text-status-good'
                      : 'bg-status-critical/15 text-status-critical',
                  )}
                >
                  {actionLabel(hoveredPoint.action)}
                </span>
              ) : null}
            </div>
            <dl className="space-y-0.5">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-ink-muted">Valor de la cuenta</dt>
                <dd className="text-right font-medium text-ink">
                  {formatCurrency(hoveredPoint.value)}
                </dd>
              </div>
              {hoveredPoint.drawdown !== null ? (
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Caída desde el máximo</dt>
                  <dd
                    className={cn(
                      'text-right font-medium',
                      hoveredPoint.drawdown < 0 ? 'text-status-critical' : 'text-ink-secondary',
                    )}
                  >
                    {formatDrawdown(hoveredPoint.drawdown)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </div>
      <LightweightChartsCredit />
    </div>
  );
}

function toUtcTimestamp(value?: string): UTCTimestamp | null {
  if (!value) return null;
  const milliseconds = new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) return null;
  return Math.floor(milliseconds / 1000) as UTCTimestamp;
}

function readAppFontFamily(): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return FALLBACK_FONT;
  }
  const font = getComputedStyle(document.body).fontFamily.trim();
  return font || FALLBACK_FONT;
}

function computeTooltipPosition(
  x: number,
  y: number,
  containerWidth: number,
  containerHeight: number,
  tooltipWidth: number,
  tooltipHeight: number,
): { left: number; top: number } {
  const prefersRight = x + TOOLTIP_OFFSET + tooltipWidth <= containerWidth - TOOLTIP_MARGIN;
  const rawLeft = prefersRight ? x + TOOLTIP_OFFSET : x - tooltipWidth - TOOLTIP_OFFSET;
  const maxLeft = Math.max(TOOLTIP_MARGIN, containerWidth - tooltipWidth - TOOLTIP_MARGIN);
  const left = Math.min(maxLeft, Math.max(TOOLTIP_MARGIN, rawLeft));

  const rawTop = y - 16;
  const maxTop = Math.max(TOOLTIP_MARGIN, containerHeight - tooltipHeight - TOOLTIP_MARGIN);
  const top = Math.min(maxTop, Math.max(TOOLTIP_MARGIN, rawTop));
  return { left, top };
}

function formatDateTimeEsMx(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDrawdown(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}
