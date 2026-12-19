import type { HeatmapTile } from './types.ts';

export function sectorName(tile: HeatmapTile): string {
  return tile.sector || 'Otros';
}

export function formatChangePct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Falta información';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

// Direction is also a symbol, not only green/red: the two hues are close in
// luminance, so they are hard to tell apart with color-vision deficiency.
export function formatChangeWithMark(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Falta información';
  const mark = value > 0 ? '▲ ' : value < 0 ? '▼ ' : '';
  return `${mark}${formatChangePct(value)}`;
}

export function formatMarketCap(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Falta información';
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(0)}M`;
  return `$${value.toFixed(0)}`;
}
