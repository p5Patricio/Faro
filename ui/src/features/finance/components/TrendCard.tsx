import { Panel } from '../../../components/ui/Panel.tsx';
import { cn } from '../../../lib/cn.ts';
import { formatCents } from '../lib/format.ts';
import type { FinanceTrend } from '../types.ts';

// Validated pair (dataviz validate_palette.js, both surfaces pass): cobalt/amber.
// Dark amber is stepped down from the brand beam to stay inside the dark lightness band.
const VIZ_STYLE = `
  .finance-viz { --viz-in: #4472e6; --viz-out: #c4850b; }
  :root[data-theme="light"] .finance-viz { --viz-in: #2453cc; --viz-out: #8f5b00; }
`;

const shortMonth = (month: string) =>
  new Intl.DateTimeFormat('es-MX', { month: 'short' }).format(new Date(`${month}-01T00:00:00`));

const formatCompact = (cents: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(cents / 100);

interface TrendCardProps {
  trend: FinanceTrend | null;
  loading: boolean;
  error: string | null;
  currentMonth: string;
}

/** Paired columns per month: what came in vs. what went out. Degrades to a note when the trend is unavailable. */
export function TrendCard({ trend, loading, error, currentMonth }: TrendCardProps) {
  const months = trend?.months ?? [];
  const max = Math.max(1, ...months.flatMap((m) => [m.income_cents, m.expense_cents]));

  return (
    <Panel
      title={<h2 className="text-sm font-medium text-ink">Últimos 6 meses</h2>}
      actions={
        <ul className="flex items-center gap-3 text-xs text-ink-secondary">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--viz-in)' }} />
            Entró
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--viz-out)' }} />
            Salió
          </li>
        </ul>
      }
      className="finance-viz"
    >
      <style>{VIZ_STYLE}</style>
      {error || (!loading && months.length === 0) ? (
        <p className="py-6 text-sm text-ink-muted">La comparación mensual no está disponible por ahora.</p>
      ) : (
        <ul className="flex h-44 items-end gap-2 sm:gap-4" aria-label="Entró y salió por mes">
          {months.map((item) => {
            const current = item.month === currentMonth;
            const summary = `${shortMonth(item.month)}: entró ${formatCents(item.income_cents)}, salió ${formatCents(item.expense_cents)}`;
            return (
              <li key={item.month} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
                <div
                  tabIndex={0}
                  role="img"
                  aria-label={summary}
                  className="focus-ring flex h-[calc(100%-2.5rem)] items-end justify-center gap-0.5 rounded-md"
                >
                  {[
                    ['var(--viz-in)', item.income_cents],
                    ['var(--viz-out)', item.expense_cents],
                  ].map(([color, value]) => (
                    <span
                      key={color as string}
                      className="w-full max-w-6 rounded-t-[4px]"
                      style={{ background: color as string, height: `${Math.max(((value as number) / max) * 100, 1)}%` }}
                    />
                  ))}
                </div>
                <span className={cn('mt-1.5 h-4 text-center text-xs capitalize', current ? 'font-semibold text-ink' : 'text-ink-muted')}>
                  {shortMonth(item.month)}
                </span>
                <span
                  className={cn(
                    'h-4 text-center text-[11px] tabular-nums',
                    item.income_cents - item.expense_cents < 0 ? 'text-status-critical' : 'text-status-good',
                  )}
                >
                  {item.income_cents - item.expense_cents < 0 ? 'Faltó ' : 'Sobró '}
                  {formatCompact(Math.abs(item.income_cents - item.expense_cents))}
                </span>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-canvas shadow group-hover:block group-focus-within:block"
                >
                  Entró {formatCents(item.income_cents)} · Salió {formatCents(item.expense_cents)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
