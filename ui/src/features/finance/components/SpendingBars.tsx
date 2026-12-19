import { useMemo } from 'react';
import { Panel } from '../../../components/ui/Panel.tsx';
import { cn } from '../../../lib/cn.ts';
import { BASE_CURRENCY, formatCents } from '../lib/format.ts';
import type { CategoryBreakdownRow } from '../types.ts';

interface SpendingBarsProps {
  breakdown: CategoryBreakdownRow[];
  onSelectCategory: (categoryId: string | null) => void;
}

/**
 * Where the month's money went: one horizontal bar per expense category, longest
 * first. A single series, so a single hue; the uncategorized row stays neutral gray.
 * Each bar is a button that jumps to the matching movements.
 */
export function SpendingBars({ breakdown, onSelectCategory }: SpendingBarsProps) {
  const rows = useMemo(
    () => breakdown.filter((row) => row.actual_cents > 0).sort((a, b) => b.actual_cents - a.actual_cents),
    [breakdown],
  );
  const total = rows.reduce((sum, row) => sum + row.actual_cents, 0);
  const max = rows[0]?.actual_cents ?? 0;

  return (
    <Panel title={<h2 className="text-sm font-medium text-ink">¿En qué se fue el dinero?</h2>}>
      {rows.length === 0 ? (
        <p className="py-6 text-sm text-ink-muted">Este mes todavía no hay gastos.</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((row) => {
            const uncategorized = row.category_id === null;
            const label = uncategorized ? 'Sin revisar' : row.category_name;
            const share = Math.round((row.actual_cents / total) * 100);
            const amount = formatCents(row.actual_cents, BASE_CURRENCY);
            return (
              <li key={row.category_id ?? 'uncategorized'}>
                <button
                  type="button"
                  onClick={() => onSelectCategory(row.category_id)}
                  aria-label={`${label}: ${amount}, ${share}% del gasto. Ver movimientos`}
                  className="focus-ring group relative grid w-full grid-cols-[minmax(0,12rem)_minmax(0,1fr)_7.5rem] items-center gap-3 rounded-md px-1 py-1.5 text-left hover:bg-surface-2/60"
                >
                  <span className="flex items-center gap-1.5 truncate text-sm text-ink">
                    {row.emoji ? <span aria-hidden="true">{row.emoji}</span> : null}
                    <span className="truncate">{label}</span>
                  </span>
                  <span aria-hidden="true" className="h-3 rounded-r-[4px] bg-surface-2">
                    <span
                      className={cn('block h-full rounded-r-[4px]', uncategorized ? 'bg-ink-muted/60' : 'bg-cobalt')}
                      style={{ width: `${Math.max((row.actual_cents / max) * 100, 2)}%` }}
                    />
                  </span>
                  <span className="text-right text-sm tabular-nums text-ink-secondary">{amount}</span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-7 right-2 z-10 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-canvas shadow group-hover:block group-focus-visible:block"
                  >
                    {amount} · {share}% del gasto
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
