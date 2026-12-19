import { useMemo } from 'react';
import { formatChangeWithMark, sectorName } from './heatmapFormat.ts';
import type { HeatmapTile } from './types.ts';

/** Market-cap-weighted % change per sector, biggest sector first. */
function summarizeSectors(tiles: HeatmapTile[]) {
  const bySector = new Map<string, { cap: number; weighted: number }>();
  for (const tile of tiles) {
    if (
      tile.market_cap === null ||
      !Number.isFinite(tile.market_cap) ||
      tile.market_cap <= 0 ||
      tile.change_pct === null ||
      !Number.isFinite(tile.change_pct)
    ) {
      continue;
    }
    const total = bySector.get(sectorName(tile)) ?? { cap: 0, weighted: 0 };
    total.cap += tile.market_cap;
    total.weighted += tile.market_cap * tile.change_pct;
    bySector.set(sectorName(tile), total);
  }
  return [...bySector]
    .map(([name, { cap, weighted }]) => ({ name, cap, changePct: weighted / cap }))
    .sort((a, b) => b.cap - a.cap);
}

/**
 * Every sector by name, always visible: the on-map header cannot fit in a small
 * or narrow sector box (a 5 px wide Real Estate), so this is the reliable list.
 */
export function SectorSummary({ tiles }: { tiles: HeatmapTile[] }) {
  const sectors = useMemo(() => summarizeSectors(tiles), [tiles]);
  if (sectors.length === 0) return null;
  return (
    <div className="mt-2 space-y-1">
      <p className="text-xs text-ink-secondary">Sectores · cambio ponderado por capitalización</p>
      <ul aria-label="Resumen por sector" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {sectors.map((sector) => (
          <li key={sector.name}>
            <span className="font-medium text-ink">{sector.name}</span>{' '}
            <span className="tabular-nums">{formatChangeWithMark(sector.changePct)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
