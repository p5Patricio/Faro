// Mirrors the `${API_BASE_URL}/heatmap?market=us|mx|ca` contract (api/routers/heatmap.py).

export type HeatmapMarket = 'us' | 'mx' | 'ca';

export interface HeatmapTile {
  ticker: string;
  name: string;
  sector: string;
  /** Latest stored real market cap, or `null` when unavailable. */
  market_cap: number | null;
  /** Daily percentage change, or `null` when fewer than two closes exist. */
  change_pct: number | null;
  price: number;
  /** Currency of `price` and `market_cap`. */
  currency: 'USD' | 'MXN' | 'CAD';
  /** Latest price ISO timestamp for this tile, when available. */
  as_of?: string | null;
}
