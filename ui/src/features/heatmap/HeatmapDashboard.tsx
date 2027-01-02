import { useMemo, useState } from 'react';
import { IconLayoutGrid } from '@tabler/icons-react';
import {
  TreemapChart,
  type TreemapGroupInput,
  type TreemapLeafInput,
} from '../../components/charts/TreemapChart.tsx';
import { DataBadge } from '../../components/ui/DataBadge.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { MissingData, MissingValue } from '../../components/ui/MissingData.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { COLOR_DOMAIN_PCT, TILE_TEXT_COLOR, tileFillColor } from './heatmapColors.ts';
import { formatChangePct, formatChangeWithMark, formatMarketCap, sectorName } from './heatmapFormat.ts';
import { HeatmapTable } from './HeatmapTable.tsx';
import { useHeatmap } from './hooks/useHeatmapApi.ts';
import { SectorSummary } from './SectorSummary.tsx';
import type { HeatmapMarket, HeatmapTile } from './types.ts';

type HeatmapView = 'map' | 'table';

const VIEW_OPTIONS: SegmentOption<HeatmapView>[] = [
  { value: 'map', label: 'Mapa' },
  { value: 'table', label: 'Tabla' },
];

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

function buildSectorGroups(tiles: HeatmapTile[]): TreemapGroupInput<HeatmapTile>[] {
  const bySector = new Map<string, TreemapLeafInput<HeatmapTile>[]>();
  for (const tile of tiles) {
    if (tile.market_cap === null || !Number.isFinite(tile.market_cap) || tile.market_cap <= 0) continue;
    const sector = sectorName(tile);
    const changeText = formatChangePct(tile.change_pct);
    const leaf: TreemapLeafInput<HeatmapTile> = {
      id: tile.ticker,
      label: tile.ticker,
      sublabel: formatChangeWithMark(tile.change_pct),
      value: tile.market_cap,
      color: tileFillColor(tile.change_pct),
      textColor: TILE_TEXT_COLOR,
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
        Precio: {Number.isFinite(tile.price) ? `$${tile.price.toFixed(2)} ${tile.currency}` : <MissingValue reason="Sin precio reciente" />} ·
        Cambio:{' '}
        {tile.change_pct !== null && Number.isFinite(tile.change_pct) ? (
          formatChangePct(tile.change_pct)
        ) : (
          <MissingValue reason="Sin variación: solo hay un precio registrado" />
        )}
      </p>
      <p className="tabular-nums text-ink-secondary">
        Cap. de mercado:{' '}
        {tile.market_cap !== null && Number.isFinite(tile.market_cap) ? (
          `${formatMarketCap(tile.market_cap)} ${tile.currency}`
        ) : (
          <MissingValue reason="Sin capitalización real" />
        )}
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
  const [view, setView] = useState<HeatmapView>('map');
  const { data: tiles, loading, error, refetch } = useHeatmap(market);
  const mappableTiles = useMemo(
    () => tiles.filter((tile) => tile.market_cap !== null && Number.isFinite(tile.market_cap) && tile.market_cap > 0),
    [tiles],
  );
  const missingCapCount = tiles.length - mappableTiles.length;
  const missingChangeCount = useMemo(
    () => tiles.filter((tile) => tile.change_pct === null || !Number.isFinite(tile.change_pct)).length,
    [tiles],
  );
  const latestAsOf = useMemo(() => {
    let bestMs = -Infinity;
    let bestIso: string | null = null;
    for (const tile of tiles) {
      if (!tile.as_of) continue;
      const ms = Date.parse(tile.as_of);
      if (!Number.isNaN(ms) && ms > bestMs) {
        bestMs = ms;
        bestIso = tile.as_of;
      }
    }
    return bestIso;
  }, [tiles]);
  const missingCapNote =
    missingCapCount === 1
      ? '1 acción no aparece en el mapa porque falta su capitalización real'
      : `${missingCapCount} acciones no aparecen en el mapa porque falta su capitalización real`;
  const groups = useMemo(() => buildSectorGroups(mappableTiles), [mappableTiles]);
  const firstLoad = loading && tiles.length === 0;

  return (
    <Panel
      title={`Mapa de mercado (${MARKET_TITLES[market]})`}
      className="rounded-xl p-5"
      icon={<IconLayoutGrid aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      actions={
        tiles.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <DataBadge source="Precios" timestamp={latestAsOf} staleAfterHours={72} skipWeekends dailyBar />
            <span className="text-xs text-ink-muted">{tiles.length} tickers</span>
          </div>
        ) : null
      }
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
          <SegmentedControl
            label="Vista"
            value={view}
            onChange={setView}
            options={VIEW_OPTIONS}
            idPrefix="heatmap-view"
            className="w-full sm:w-fit 2xl:w-full"
          />
        </div>

        <div className="min-w-0 2xl:col-start-1 2xl:row-span-2 2xl:row-start-1">
          {firstLoad ? (
            <div className="space-y-3">
              <SkeletonLines rows={2} className="w-48" />
              <div className="h-[460px] rounded-lg border border-hairline/60 bg-inset sm:h-[520px] lg:h-[min(78vh,760px)] 2xl:h-[min(82vh,880px)]" />
            </div>
          ) : error ? (
            <MissingData reason={error} onRetry={() => void refetch()} />
          ) : tiles.length === 0 ? (
            <MissingData reason="Sin datos de mercado para mostrar." />
          ) : view === 'map' ? (
            <div role="tabpanel" id="heatmap-view-panel-map" aria-labelledby="heatmap-view-tab-map">
              {mappableTiles.length > 0 ? (
                <>
                  <TreemapChart
                    groups={groups}
                    ariaLabel={`Mapa de calor del mercado ${MARKET_TITLES[market]} con ${mappableTiles.length} emisoras`}
                    heightClassName="h-[460px] sm:h-[520px] lg:h-[min(78vh,760px)] 2xl:h-[min(82vh,880px)]"
                    renderTooltip={(leaf) => <HeatmapTooltip tile={leaf.meta} />}
                  />
                  {missingCapCount > 0 ? (
                    <p className="mt-2 text-xs text-ink-secondary">{missingCapNote}</p>
                  ) : null}
                  <SectorSummary tiles={mappableTiles} />
                </>
              ) : (
                <MissingData
                  reason={missingCapNote}
                  hint="Cambia a la vista de tabla para ver precios y variaciones."
                />
              )}
            </div>
          ) : (
            <div role="tabpanel" id="heatmap-view-panel-table" aria-labelledby="heatmap-view-tab-table">
              <HeatmapTable
                tiles={tiles}
                ariaLabel={`Tabla del mercado ${MARKET_TITLES[market]} con ${tiles.length} emisoras, ordenada por capitalización`}
              />
            </div>
          )}
        </div>

        {!error && !firstLoad && mappableTiles.length > 0 && view === 'map' ? (
          <div className="flex flex-col items-center gap-2 text-[11px] tabular-nums text-ink-secondary 2xl:col-start-2 2xl:row-start-2 2xl:items-stretch 2xl:rounded-lg 2xl:border 2xl:border-hairline/60 2xl:bg-inset 2xl:p-3">
            <div className="flex w-full items-center justify-center gap-2 2xl:justify-start">
              <span>-{COLOR_DOMAIN_PCT}%</span>
              <div
                aria-hidden="true"
                className="h-2.5 w-36 rounded-full border border-hairline/60 2xl:flex-1"
                style={{
                  background:
                    'linear-gradient(to right, var(--color-heat-down), var(--color-surface-2), var(--color-heat-up))',
                }}
              />
              <span>+{COLOR_DOMAIN_PCT}%</span>
            </div>
            {missingChangeCount > 0 ? (
              <p className="flex items-center gap-1.5 text-[11px] font-sans text-ink-secondary">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-hairline/70 bg-surface-2"
                />
                <span>Sin variación: solo hay un precio registrado</span>
              </p>
            ) : null}
          </div>
        ) : !error && !firstLoad && missingChangeCount > 0 ? (
          <p className="flex items-center gap-1.5 text-[11px] text-ink-secondary 2xl:col-start-2 2xl:row-start-2 2xl:rounded-lg 2xl:border 2xl:border-hairline/60 2xl:bg-inset 2xl:p-3">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-hairline/70 bg-surface-2"
            />
            <span>Sin variación: solo hay un precio registrado</span>
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
