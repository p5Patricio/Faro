import { useMemo, useState } from 'react';
import { IconLayoutGrid } from '@tabler/icons-react';
import {
  TreemapChart,
  type TreemapGroupInput,
  type TreemapLeafInput,
} from '../../components/charts/TreemapChart.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { useDocumentTheme, type Theme } from '../../lib/theme.ts';
import { useHeatmap } from './hooks/useHeatmapApi.ts';
import type { HeatmapMarket, HeatmapTile } from './types.ts';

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

// Diverging negative -> neutral surface-2 -> positive scale keyed to
// `change_pct` (green = up, red = down). Fixed +/-6% domain so an outlier
// ticker on a volatile day does not wash out the rest of the map.
const COLOR_DOMAIN_PCT = 6;

function tileFillColor(changePct: number): string {
  const ratio = Math.min(1, Math.abs(changePct) / COLOR_DOMAIN_PCT);
  const weight = Math.round(ratio * 100);
  if (weight === 0) return 'var(--color-surface-2)';
  const statusToken = changePct > 0 ? 'var(--color-status-good)' : 'var(--color-status-critical)';
  return `color-mix(in srgb, ${statusToken} ${weight}%, var(--color-surface-2))`;
}

function tileTextColor(changePct: number, theme: Theme): string {
  const ratio = Math.min(1, Math.abs(changePct) / COLOR_DOMAIN_PCT);
  if (theme === 'light' && ratio >= 0.45) {
    return 'var(--color-surface)';
  }
  return 'var(--color-ink)';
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

function buildSectorGroups(tiles: HeatmapTile[], theme: Theme): TreemapGroupInput<HeatmapTile>[] {
  const bySector = new Map<string, TreemapLeafInput<HeatmapTile>[]>();
  for (const tile of tiles) {
    const sector = tile.sector || 'Otros';
    const changeText = formatChangePct(tile.change_pct);
    const leaf: TreemapLeafInput<HeatmapTile> = {
      id: tile.ticker,
      label: tile.ticker,
      sublabel: changeText,
      value: tile.market_cap,
      color: tileFillColor(tile.change_pct),
      textColor: tileTextColor(tile.change_pct, theme),
      ariaLabel: `${tile.ticker} · ${tile.name} · ${changeText}`,
      meta: tile,
    };
    const existing = bySector.get(sector);
    if (existing) {
      existing.push(leaf);
    } else {
      bySector.set(sector, [leaf]);
    }
  }
  return Array.from(bySector.entries()).map(([name, children]) => ({ name, children }));
}

function HeatmapTooltip({ tile }: { tile: HeatmapTile }) {
  return (
    <div className="space-y-0.5 leading-snug">
      <p className="font-semibold text-ink">
        {tile.ticker} · {tile.name}
      </p>
      <p className="text-ink-muted">{tile.sector}</p>
      <p className="tabular-nums text-ink-secondary">
        Precio: ${tile.price.toFixed(2)} {tile.currency} · Cambio: {formatChangePct(tile.change_pct)}
      </p>
      <p className="tabular-nums text-ink-secondary">
        Cap. de mercado{tile.market_cap_estimated ? ' (estimada)' : ''}: {formatMarketCap(tile.market_cap)}{' '}
        {tile.currency}
      </p>
    </div>
  );
}

/**
 * Finviz-style market heatmap: Rosen squarified treemap grouped by sector,
 * sized by market cap and colored by the day's % change. Owns the data fetch
 * via `hooks/useHeatmapApi.ts`.
 */
export function HeatmapDashboard() {
  const [market, setMarket] = useState<HeatmapMarket>('us');
  const theme = useDocumentTheme();
  const { data: tiles, loading, error, refetch } = useHeatmap(market);
  const groups = useMemo(() => buildSectorGroups(tiles, theme), [tiles, theme]);
  const firstLoad = loading && tiles.length === 0;
  const allEstimated = tiles.length > 0 && tiles.every((tile) => tile.market_cap_estimated);

  return (
    <Panel
      title={`Mapa de mercado (${MARKET_TITLES[market]})`}
      icon={<IconLayoutGrid aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      actions={tiles.length > 0 ? <span className="text-xs text-ink-muted">{tiles.length} tickers</span> : null}
    >
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-rows-[auto_1fr] 2xl:items-start">
        <div className="space-y-2 2xl:col-start-2 2xl:row-start-1">
          <SegmentedControl
            label="Mercado"
            value={market}
            onChange={setMarket}
            options={MARKET_OPTIONS}
            className="w-full sm:w-fit 2xl:w-full"
          />
          {!firstLoad && allEstimated ? (
            <p className="max-w-[70ch] text-xs text-ink-secondary">
              Capitalización estimada: aún no hay datos reales para este mercado.
            </p>
          ) : null}
        </div>

        <div className="min-w-0 2xl:col-start-1 2xl:row-span-2 2xl:row-start-1">
          {firstLoad ? (
            <div className="space-y-3">
              <SkeletonLines rows={2} className="w-48" />
              <div className="h-[460px] rounded-lg border border-hairline/60 bg-inset sm:h-[520px] lg:h-[min(78vh,760px)] 2xl:h-[min(82vh,880px)]" />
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
            <TreemapChart
              groups={groups}
              ariaLabel={`Mapa de calor del mercado ${MARKET_TITLES[market]} con ${tiles.length} emisoras`}
              heightClassName="h-[460px] sm:h-[520px] lg:h-[min(78vh,760px)] 2xl:h-[min(82vh,880px)]"
              renderTooltip={(leaf) => <HeatmapTooltip tile={leaf.meta} />}
            />
          )}
        </div>

        {!firstLoad && tiles.length > 0 ? (
          <div className="flex items-center justify-center gap-2 text-[11px] tabular-nums text-ink-secondary 2xl:col-start-2 2xl:row-start-2 2xl:justify-start 2xl:rounded-lg 2xl:border 2xl:border-hairline/60 2xl:bg-inset 2xl:p-3">
            <span>-{COLOR_DOMAIN_PCT}%</span>
            <div
              aria-hidden="true"
              className="h-2.5 w-36 rounded-full border border-hairline/60 2xl:flex-1"
              style={{
                background:
                  'linear-gradient(to right, var(--color-status-critical), var(--color-surface-2), var(--color-status-good))',
              }}
            />
            <span>+{COLOR_DOMAIN_PCT}%</span>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
