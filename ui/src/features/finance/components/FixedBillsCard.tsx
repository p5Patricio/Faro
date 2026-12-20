import { IconAlertTriangle, IconCheck, IconClock } from '@tabler/icons-react';
import { Panel } from '../../../components/ui/Panel.tsx';
import { cn } from '../../../lib/cn.ts';
import { BASE_CURRENCY, formatCents, formatShortDate } from '../lib/format.ts';
import type { RecurringBill } from '../types.ts';

interface FixedBillsCardProps {
  bills: RecurringBill[];
  onGoToBills: () => void;
}

const MONTHLY_FACTOR: Record<string, number> = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1 };

function billStatus(bill: RecurringBill) {
  if (bill.next_status === 'paid') return { label: 'Pagado', Icon: IconCheck, className: 'text-status-good' };
  const due = bill.next_due_date;
  if (!due) return { label: 'Sin fecha', Icon: IconClock, className: 'text-ink-muted' };
  const today = new Date().toISOString().slice(0, 10);
  if (due < today) return { label: `Vencido · ${formatShortDate(due)}`, Icon: IconAlertTriangle, className: 'text-status-critical' };
  return { label: `Vence ${formatShortDate(due)}`, Icon: IconClock, className: 'text-ink-secondary' };
}

/** The space's recurring bills with their next due date or paid state, and what they add up to per month. */
export function FixedBillsCard({ bills, onGoToBills }: FixedBillsCardProps) {
  const active = bills.filter((bill) => bill.is_active);
  const monthlyTotal = active.reduce(
    (sum, bill) => sum + Math.round(bill.amount_cents * (MONTHLY_FACTOR[bill.frequency] ?? 1)),
    0,
  );

  return (
    <Panel title={<h2 className="text-sm font-medium text-ink">Pagos fijos</h2>}>
      {active.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-4">
          <p className="text-sm text-ink-muted">Todavía no registras pagos fijos.</p>
          <button
            type="button"
            onClick={onGoToBills}
            className="focus-ring touch-target inline-flex h-9 items-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt hover:bg-cobalt/15"
          >
            Agregar pago fijo
          </button>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-hairline/60">
            {active.map((bill) => {
              const { label, Icon, className } = billStatus(bill);
              return (
                <li key={bill.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{bill.name}</p>
                    <p className={cn('flex items-center gap-1 text-xs', className)}>
                      <Icon aria-hidden="true" size={13} stroke={1.75} />
                      {label}
                    </p>
                  </div>
                  <p className="text-sm tabular-nums text-ink">{formatCents(bill.amount_cents, bill.currency)}</p>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 flex items-baseline justify-between border-t border-hairline pt-3 text-sm">
            <span className="font-medium text-ink-secondary">Total fijo al mes</span>
            <span className="font-display text-lg tabular-nums text-ink">{formatCents(monthlyTotal, BASE_CURRENCY)}</span>
          </p>
        </>
      )}
    </Panel>
  );
}
