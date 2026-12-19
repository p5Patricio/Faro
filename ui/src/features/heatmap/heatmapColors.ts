// Diverging ramp keyed to `change_pct`: neutral surface-2 -> heat-up / heat-down.
// Fixed +/-6% domain so an outlier ticker on a volatile day does not wash out
// the rest of the map.
export const COLOR_DOMAIN_PCT = 6;

/** Share (0-100) of the ramp endpoint mixed into the tile color. */
export function rampWeight(changePct: number): number {
  return Math.round(Math.min(1, Math.abs(changePct) / COLOR_DOMAIN_PCT) * 100);
}

export function tileFillColor(changePct: number | null): string {
  if (changePct === null || !Number.isFinite(changePct)) return 'var(--color-surface-2)';
  const weight = rampWeight(changePct);
  if (weight === 0) return 'var(--color-surface-2)';
  const endpoint = changePct > 0 ? 'var(--color-heat-up)' : 'var(--color-heat-down)';
  return `color-mix(in srgb, ${endpoint} ${weight}%, var(--color-surface-2))`;
}

// One ink for every tile: swapping text colors mid-ramp leaves a contrast valley,
// so the endpoints (--color-heat-*) are tuned to keep this ink above 4.5:1.
export const TILE_TEXT_COLOR = 'var(--color-ink)';
