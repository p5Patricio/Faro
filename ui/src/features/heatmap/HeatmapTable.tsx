import { useMemo } from 'react';
import { DataTable, type Column } from '../../components/ui/DataTable.tsx';
import { MissingValue } from '../../components/ui/MissingData.tsx';
import { formatChangeWithMark, formatMarketCap, sectorName } from './heatmapFormat.ts';
import type { HeatmapTile } from './types.ts';

// Text on the table surface: status-good / status-critical pass 4.5:1 in both themes.
function changeClass(value: number): string {
  if (value > 0) return 'text-status-good';
  if (value < 0) return 'text-status-critical';
  return 'text-ink-secondary';
}

const COLUMNS: Column<HeatmapTile>[] = [
  {
    key: 'ticker',
    header: 'Emisora',
    render: (tile) => (
      <>
        <span className="font-semibold text-ink">{tile.ticker}</span>{' '}
        <span className="text-ink-muted">{tile.name}</span>
      </>
    ),
  },
  { key: 'sector', header: 'Sector', priority: 'secondary', render: sectorName },
  {
    key: 'change',
    header: 'Cambio',
    numeric: true,
    render: (tile) =>
      tile.change_pct !== null && Number.isFinite(tile.change_pct) ? (
        <span className={changeClass(tile.change_pct)}>{formatChangeWithMark(tile.change_pct)}</span>
      ) : (
        <MissingValue reason="Sin variación: solo hay un precio registrado" />
      ),
  },
  {
    key: 'cap',
    header: 'Cap. de mercado',
    numeric: true,
    render: (tile) =>
      tile.market_cap !== null && Number.isFinite(tile.market_cap) ? (
        formatMarketCap(tile.market_cap)
      ) : (
        <MissingValue reason="Sin capitalización de mercado" />
      ),
  },
  {
    key: 'price',
    header: 'Precio',
    numeric: true,
    priority: 'secondary',
    render: (tile) =>
      Number.isFinite(tile.price) ? (
        `$${tile.price.toFixed(2)} ${tile.currency}`
      ) : (
        <MissingValue reason="Sin precio reciente" />
      ),
  },
];

/** The heatmap's data as a real table: the keyboard and screen-reader path through the 100+ tiles. */
export function HeatmapTable({ tiles, ariaLabel }: { tiles: HeatmapTile[]; ariaLabel: string }) {
  const rows = useMemo(() => [...tiles].sort((a, b) => (b.market_cap ?? -1) - (a.market_cap ?? -1)), [tiles]);
  return <DataTable columns={COLUMNS} rows={rows} getRowKey={(tile) => tile.ticker} ariaLabel={ariaLabel} />;
}
