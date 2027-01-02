import { useEffect, useMemo, useRef, useState } from 'react';
import { IconChartArea, IconChartCandle } from '@tabler/icons-react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { LightweightChartsCredit } from './LightweightChartsCredit.tsx';
import WarmTooltip, { WarmTooltipGroup } from './reactbits/WarmTooltip.tsx';
import { barDay } from '../lib/barDay.ts';
import { cn } from '../lib/cn.ts';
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

export type FinancialChartMode = 'candles' | 'area';

interface ChartProps {
  data: PricePoint[];
  /** BUY / SELL decisions to overlay as markers (HOLD is ignored). */
  signals?: ChartSignal[];
  defaultMode?: FinancialChartMode;
  height?: number;
  colors?: {
    backgroundColor?: string;
    lineColor?: string;
    textColor?: string;
    areaTopColor?: string;
    areaBottomColor?: string;
  };
}

interface NormalizedPricePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

interface HoverState {
  timeKey: string;
  x: number;
  y: number;
  containerWidth: number;
  containerHeight: number;
}

const FALLBACK_FONT =
  "'Archivo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const TOOLTIP_WIDTH = 196;
const TOOLTIP_HEIGHT_CANDLES = 148;
const TOOLTIP_HEIGHT_AREA = 84;
const TOOLTIP_MARGIN = 10;
const TOOLTIP_OFFSET = 14;

export function FinancialChart({
  data,
  signals = [],
  defaultMode = 'candles',
  height = 420,
  colors,
}: ChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const theme = useDocumentTheme();
  const [mode, setMode] = useState<FinancialChartMode>(defaultMode);
  const [hover, setHover] = useState<HoverState | null>(null);

  const normalizedData = useMemo<NormalizedPricePoint[]>(() => {
    const byDate = new Map<string, NormalizedPricePoint>();
    for (const item of data) {
      if (!item.timestamp) continue;
      const time = barDay(item.timestamp);
      if (!time) continue;
      const close = parseFinite(item.close);
      if (close === null) continue;
      const open = parseFinite(item.open) ?? close;
      const rawHigh = parseFinite(item.high) ?? close;
      const rawLow = parseFinite(item.low) ?? close;
      const high = Math.max(rawHigh, open, close);
      const low = Math.min(rawLow, open, close);
      const rawVolume = parseFinite(item.volume);
      const volume = rawVolume !== null && rawVolume >= 0 ? rawVolume : null;

      byDate.set(time, { time, open, high, low, close, volume });
    }
    return Array.from(byDate.values()).sort((a, b) => a.time.localeCompare(b.time));
  }, [data]);

  const pointByTime = useMemo(() => {
    const map = new Map<string, NormalizedPricePoint>();
    for (const point of normalizedData) {
      map.set(point.time, point);
    }
    return map;
  }, [normalizedData]);

  const hasVolume = useMemo(
    () => normalizedData.some((point) => point.volume !== null && point.volume > 0),
    [normalizedData],
  );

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
      fontFamily: readAppFontFamily(),
      areaTopColor: colors?.areaTopColor ?? hexToRgba(lineColor, isLight ? 0.22 : 0.26),
      areaBottomColor: colors?.areaBottomColor ?? hexToRgba(lineColor, 0.01),
      gridColor: hexToRgba(hairline, isLight ? 0.42 : 0.26),
      crosshairColor: hexToRgba(hairline, isLight ? 0.85 : 0.7),
      goodColor,
      criticalColor,
      volumeUpColor: hexToRgba(goodColor, isLight ? 0.28 : 0.3),
      volumeDownColor: hexToRgba(criticalColor, isLight ? 0.28 : 0.3),
    };
  }, [theme, colors]);

  const markers = useMemo<SeriesMarker<Time>[]>(() => {
    return signals
      .filter((s) => s.timestamp && (s.action === 'BUY' || s.action === 'SELL'))
      .map((s) => {
        const sell = s.action === 'SELL';
        return {
          time: barDay(s.timestamp as string) as Time,
          position: sell ? 'aboveBar' : 'belowBar',
          color: sell ? palette.criticalColor : palette.goodColor,
          shape: sell ? 'arrowDown' : 'arrowUp',
          text: s.action,
        } satisfies SeriesMarker<Time>;
      })
      .sort((a, b) => String(a.time).localeCompare(String(b.time)));
  }, [signals, palette.criticalColor, palette.goodColor]);

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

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
        scaleMargins: hasVolume ? { top: 0.08, bottom: 0.24 } : { top: 0.1, bottom: 0.08 },
      },
      timeScale: {
        borderVisible: false,
        rightOffset: 4,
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

    const mainSeries =
      mode === 'candles'
        ? chart.addSeries(CandlestickSeries, {
            upColor: palette.goodColor,
            downColor: palette.criticalColor,
            borderUpColor: palette.goodColor,
            borderDownColor: palette.criticalColor,
            wickUpColor: palette.goodColor,
            wickDownColor: palette.criticalColor,
            priceLineVisible: false,
          })
        : chart.addSeries(AreaSeries, {
            lineColor: palette.lineColor,
            topColor: palette.areaTopColor,
            bottomColor: palette.areaBottomColor,
            lineWidth: 2,
            priceLineVisible: false,
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 4,
          });

    if (mode === 'candles') {
      mainSeries.setData(
        normalizedData.map((point) => ({
          time: point.time as Time,
          open: point.open,
          high: point.high,
          low: point.low,
          close: point.close,
        })),
      );
    } else {
      mainSeries.setData(
        normalizedData.map((point) => ({
          time: point.time as Time,
          value: point.close,
        })),
      );
    }

    const markersPlugin = markers.length > 0 ? createSeriesMarkers(mainSeries, markers) : null;

    if (hasVolume) {
      const volumeSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        priceLineVisible: false,
        lastValueVisible: false,
      });
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
        borderVisible: false,
      });
      volumeSeries.setData(
        normalizedData
          .filter((point): point is NormalizedPricePoint & { volume: number } => point.volume !== null)
          .map((point) => ({
            time: point.time as Time,
            value: point.volume,
            color: point.close >= point.open ? palette.volumeUpColor : palette.volumeDownColor,
          })),
      );
    }

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.time || !param.point) {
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
      const timeKey = timeToKey(param.time);
      if (!timeKey || !pointByTime.has(timeKey)) {
        setHover(null);
        return;
      }
      setHover({
        timeKey,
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
  }, [hasVolume, height, markers, mode, normalizedData, palette, pointByTime]);

  const handleModeChange = (nextMode: FinancialChartMode) => {
    if (nextMode === mode) return;
    setHover(null);
    setMode(nextMode);
  };

  const hoveredPoint = hover ? (pointByTime.get(hover.timeKey) ?? null) : null;
  const tooltipHeight = mode === 'candles' ? TOOLTIP_HEIGHT_CANDLES : TOOLTIP_HEIGHT_AREA;
  const tooltipPos = hover
    ? computeTooltipPosition(
        hover.x,
        hover.y,
        hover.containerWidth,
        hover.containerHeight,
        TOOLTIP_WIDTH,
        tooltipHeight,
      )
    : null;

  return (
    <div className="rounded-xl border border-hairline/60 bg-surface p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-ink-muted">
          {mode === 'candles' ? 'Velas OHLC' : 'Curva de cierre'}
          {hasVolume ? ' · Volumen' : ''}
        </span>

        <WarmTooltipGroup>
          <div
            role="group"
            aria-label="Tipo de gráfico"
            className="inline-flex items-center gap-0.5 rounded-lg border border-hairline/70 bg-inset p-0.5"
          >
            <WarmTooltip
              content="Mostrar gráfico de velas OHLC"
              side="bottom"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <button
                type="button"
                aria-pressed={mode === 'candles'}
                onClick={() => handleModeChange('candles')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition focus-ring touch-target',
                  mode === 'candles'
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink',
                )}
              >
                <IconChartCandle aria-hidden="true" size={14} stroke={1.75} />
                <span>Velas</span>
              </button>
            </WarmTooltip>

            <WarmTooltip
              content="Mostrar gráfico de área de cierre"
              side="bottom"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <button
                type="button"
                aria-pressed={mode === 'area'}
                onClick={() => handleModeChange('area')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition focus-ring touch-target',
                  mode === 'area'
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink',
                )}
              >
                <IconChartArea aria-hidden="true" size={14} stroke={1.75} />
                <span>Área</span>
              </button>
            </WarmTooltip>
          </div>
        </WarmTooltipGroup>
      </div>

      <div className="relative w-full" style={{ height }}>
        <div ref={chartContainerRef} className="h-full w-full" />

        {hoveredPoint && tooltipPos ? (
          <div
            role="status"
            data-testid="financial-chart-tooltip"
            className="pointer-events-none absolute z-20 min-w-[180px] rounded-lg border border-hairline bg-surface/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm tabular-nums"
            style={{ left: tooltipPos.left, top: tooltipPos.top }}
          >
            <p className="mb-1.5 text-[11px] font-medium text-ink-muted">
              {formatDateEsMx(hoveredPoint.time)}
            </p>
            {mode === 'candles' ? (
              <dl className="space-y-0.5">
                <TooltipRow label="Apertura" value={formatPrice(hoveredPoint.open)} />
                <TooltipRow label="Máximo" value={formatPrice(hoveredPoint.high)} />
                <TooltipRow label="Mínimo" value={formatPrice(hoveredPoint.low)} />
                <TooltipRow
                  label="Cierre"
                  value={formatPrice(hoveredPoint.close)}
                  valueClassName={
                    hoveredPoint.close >= hoveredPoint.open
                      ? 'font-medium text-status-good'
                      : 'font-medium text-status-critical'
                  }
                />
                {hoveredPoint.volume !== null ? (
                  <TooltipRow
                    label="Volumen"
                    value={formatVolume(hoveredPoint.volume)}
                    divider
                  />
                ) : null}
              </dl>
            ) : (
              <dl className="space-y-0.5">
                <TooltipRow
                  label="Cierre"
                  value={formatPrice(hoveredPoint.close)}
                  valueClassName="font-medium text-ink"
                />
                {hoveredPoint.volume !== null ? (
                  <TooltipRow
                    label="Volumen"
                    value={formatVolume(hoveredPoint.volume)}
                    divider
                  />
                ) : null}
              </dl>
            )}
          </div>
        ) : null}
      </div>
      <LightweightChartsCredit />
    </div>
  );
}

function TooltipRow({
  label,
  value,
  valueClassName,
  divider = false,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  divider?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4',
        divider && 'mt-1 border-t border-hairline/60 pt-1',
      )}
    >
      <dt className="text-ink-muted">{label}</dt>
      <dd className={cn('text-right text-ink', valueClassName)}>{value}</dd>
    </div>
  );
}

function parseFinite(value: number | string | undefined): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function readAppFontFamily(): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return FALLBACK_FONT;
  }
  const font = getComputedStyle(document.body).fontFamily.trim();
  return font || FALLBACK_FONT;
}

function timeToKey(time: Time): string | null {
  if (typeof time === 'string') return time;
  if (typeof time === 'number') {
    const d = new Date(time * 1000);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
  }
  if (time && typeof time === 'object' && 'year' in time && 'month' in time && 'day' in time) {
    return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
  }
  return null;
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

function formatDateEsMx(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return dateKey;
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatVolume(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value);
}
