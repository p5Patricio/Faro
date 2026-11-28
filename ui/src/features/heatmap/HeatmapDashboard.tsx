import { useMemo, useState } from 'react';
import * as ReactEChartsCoreModule from 'echarts-for-react/lib/core';

// `echarts-for-react/lib/core` is CJS, compiled by TypeScript as
// `exports.default = EChartsReactCore`. The dev server's esbuild
// pre-bundling unwraps that to the class itself, but `vite build`'s
// bundler (Rolldown) wraps the whole CJS `module.exports` object as this
// namespace's OWN `.default` -- so `import ReactEChartsCore from '...'`
// gets `{ default: EChartsReactCore, __esModule: true }` (an object, not a
// component) in production only, crashing with React error #130 ("element
// type is invalid... got: object"). Walk `.default` until something is
// actually a function/class, regardless of how many times it's wrapped.
function unwrapDefault<T>(mod: unknown): T {
  let candidate = mod;
  while (candidate && typeof candidate !== 'function' && 'default' in (candidate as object)) {
    candidate = (candidate as { default: unknown }).default;
  }
  return candidate as T;
}

const ReactEChartsCore = unwrapDefault<typeof import('echarts-for-react/lib/core').default>(
  ReactEChartsCoreModule,
);
import { IconLayoutGrid } from '@tabler/icons-react';
import { Panel } from '../../components/ui/Panel.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { useHeatmap } from './hooks/useHeatmapApi.ts';
import echarts from './lib/echartsCore.ts';
import type { HeatmapMarket, HeatmapTile } from './types.ts';
import { readCssColor, useDocumentTheme, type Theme } from '../../lib/theme.ts';

const MARKET_OPTIONS: SegmentOption<HeatmapMarket>[] = [
  { value: 'us', label: 'EE. UU.' },
  { value: 'mx', label: 'México' },
  { value: 'ca', label: 'Canadá' },
];

const MARKET_TITLES: Record<HeatmapMarket, string> = {
  us: 'S&P 100, EE. UU.',
  mx: 'México',
  ca: 'Canadá',
};

// Diverging red -> neutral slate -> green scale keyed to `change_pct` --
// the Finviz convention (green = up, red = down). Colors are read at runtime
// from CSS tokens so both dark and light palettes stay in sync. The domain is a
// fixed +/-6% band (values beyond clamp to the pole color) so one outlier
// ticker on a volatile day doesn't wash out every other tile's color.
const COLOR_DOMAIN_PCT = 6;

interface HeatmapPalette {
  diverging: [string, string, string];
  tooltipBg: string;
  tooltipInk: string;
  tooltipBorder: string;
  axisText: string;
  tileBorder: string;
}

function readHeatmapPalette(theme: Theme): HeatmapPalette {
  const isLight = theme === 'light';
  return {
    diverging: [
      readCssColor('--color-status-critical', isLight ? '#c22d34' : '#e0575a'),
      readCssColor('--color-ink-muted', isLight ? '#556482' : '#5b6472'),
      readCssColor('--color-status-good', isLight ? '#157a44' : '#35b06a'),
    ],
    tooltipBg: readCssColor('--color-surface-2', isLight ? '#edf1f9' : '#16213f'),
    tooltipInk: readCssColor('--color-ink', isLight ? '#0f172a' : '#eef1fb'),
    tooltipBorder: readCssColor('--color-hairline', isLight ? '#c7d2e5' : '#2b3d68'),
    axisText: readCssColor('--color-ink-secondary', isLight ? '#3b4966' : '#aab3cf'),
    tileBorder: readCssColor('--color-canvas', isLight ? '#f4f6fb' : '#0a0f1e'),
  };
}

interface TreemapNode {
  name: string;
  value: [number, number];
  ticker: string;
  companyName: string;
  sector: string;
  price: number;
  change_pct: number;
  market_cap: number;
  currency: HeatmapTile['currency'];
  market_cap_estimated: boolean;
}

function toTreemapNode(tile: HeatmapTile): TreemapNode {
  return {
    // ECharts' own "name" field (breadcrumb/id) -- the ticker, not the
    // full company name, which is kept separately as `companyName` below.
    name: tile.ticker,
    // value[0] sizes the tile (market_cap); value[1] is what visualMap's
    // `dimension: 1` reads to color it (change_pct).
    value: [tile.market_cap, tile.change_pct],
    ticker: tile.ticker,
    companyName: tile.name,
    sector: tile.sector,
    price: tile.price,
    change_pct: tile.change_pct,
    market_cap: tile.market_cap,
    currency: tile.currency,
    market_cap_estimated: tile.market_cap_estimated,
  };
}

function formatChangePct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

function formatMarketCap(value: number): string {
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(0)}M`;
  return `$${value.toFixed(0)}`;
}

function buildTreemapOption(tiles: HeatmapTile[], palette: HeatmapPalette) {
  return {
    backgroundColor: 'transparent',
    tooltip: {
      borderWidth: 1,
      borderColor: palette.tooltipBorder,
      backgroundColor: palette.tooltipBg,
      textStyle: { color: palette.tooltipInk },
      formatter: (info: { data: TreemapNode }) => {
        const node = info.data;
        return [
          `<strong>${node.ticker}</strong> &middot; ${node.companyName}`,
          node.sector,
          `Precio: $${node.price.toFixed(2)} ${node.currency} &nbsp; Cambio: ${formatChangePct(node.change_pct)}`,
          // "estimada" only while the value is a placeholder proxy, not
          // sourced market-cap data: see the market_cap doc in ../types.ts.
          `Cap. de mercado${node.market_cap_estimated ? ' (estimada)' : ''}: ${formatMarketCap(node.market_cap)} ${node.currency}`,
        ].join('<br/>');
      },
    },
    visualMap: {
      show: true,
      type: 'continuous',
      min: -COLOR_DOMAIN_PCT,
      max: COLOR_DOMAIN_PCT,
      dimension: 1,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 4,
      itemWidth: 14,
      itemHeight: 120,
      text: [`+${COLOR_DOMAIN_PCT}%`, `-${COLOR_DOMAIN_PCT}%`],
      textStyle: { color: palette.axisText, fontSize: 11 },
      inRange: { color: palette.diverging },
    },
    series: [
      {
        type: 'treemap',
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        itemStyle: { borderColor: palette.tileBorder, borderWidth: 2, gapWidth: 2 },
        upperLabel: { show: false },
        label: {
          show: true,
          overflow: 'truncate',
          color: '#fff',
          formatter: (info: { data: TreemapNode }) =>
            `{ticker|${info.data.ticker}}\n{pct|${formatChangePct(info.data.change_pct)}}`,
          rich: {
            ticker: { fontSize: 13, fontWeight: 600, lineHeight: 18, color: '#fff' },
            pct: { fontSize: 11, lineHeight: 14, color: 'rgba(255,255,255,0.85)' },
          },
        },
        data: tiles.map(toTreemapNode),
      },
    ],
  };
}

/**
 * Finviz-style market heatmap: one treemap tile per ticker of the selected
 * market (EE. UU., México or Canadá), sized by market cap and colored by the
 * day's %% change. The selection lives here, so it survives while the user
 * stays on this view. Mirrors `features/finance/FinanceDashboard.tsx`'s
 * container shape: owns the data fetch via `hooks/useHeatmapApi.ts` and hands
 * it to the chart.
 */
export function HeatmapDashboard() {
  const [market, setMarket] = useState<HeatmapMarket>('us');
  const theme = useDocumentTheme();
  const { data: tiles, loading, error, refetch } = useHeatmap(market);
  const option = useMemo(() => buildTreemapOption(tiles, readHeatmapPalette(theme)), [tiles, theme]);
  const firstLoad = loading && tiles.length === 0;
  const allEstimated = tiles.length > 0 && tiles.every((tile) => tile.market_cap_estimated);

  return (
    <Panel
      title={`Mapa de mercado (${MARKET_TITLES[market]})`}
      icon={<IconLayoutGrid aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      actions={tiles.length > 0 ? <span className="text-xs text-ink-muted">{tiles.length} tickers</span> : null}
    >
      <div className="space-y-3">
        <SegmentedControl
          label="Mercado"
          value={market}
          onChange={setMarket}
          options={MARKET_OPTIONS}
          className="max-w-sm"
        />
        {firstLoad ? (
          <div className="space-y-3">
            <SkeletonLines rows={2} className="max-w-xs" />
            <div className="h-[520px] rounded-lg border border-hairline/60 bg-inset" />
          </div>
        ) : error && tiles.length === 0 ? (
          <EmptyState
            variant="error"
            icon={<IconLayoutGrid aria-hidden="true" size={24} stroke={1.75} />}
            title={error}
            onRetry={() => void refetch()}
          />
        ) : tiles.length === 0 ? (
          <EmptyState
            icon={<IconLayoutGrid aria-hidden="true" size={24} stroke={1.75} />}
            title="Sin datos de mercado para mostrar."
          />
        ) : (
          <>
            {allEstimated ? (
              <p className="text-xs text-ink-secondary">
                Capitalización estimada: aún no hay datos reales para este mercado.
              </p>
            ) : null}
            <ReactEChartsCore
              echarts={echarts}
              option={option}
              notMerge
              lazyUpdate
              style={{ height: 560, width: '100%' }}
              opts={{ renderer: 'canvas' }}
            />
          </>
        )}
      </div>
    </Panel>
  );
}
