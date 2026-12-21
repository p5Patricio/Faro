import { formatDateOnly, shiftMonth } from '../finance/lib/format.ts';
import type { RecurringBill, TrendMonth } from '../finance/types.ts';

export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export interface BillsOutlook {
  overdue: RecurringBill[];
  dueThisWeek: RecurringBill[];
  weekTotalCents: number;
}

/** Unpaid active bills that are overdue or fall due within the next 7 days (today included). */
export function billsOutlook(bills: RecurringBill[], now: Date): BillsOutlook {
  const today = formatDateOnly(now);
  const limit = formatDateOnly(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const open = bills
    .filter((bill) => bill.is_active && bill.next_status !== 'paid' && bill.next_due_date)
    .sort((a, b) => String(a.next_due_date).localeCompare(String(b.next_due_date)));
  const overdue = open.filter((bill) => String(bill.next_due_date) < today);
  const dueThisWeek = open.filter((bill) => {
    const due = String(bill.next_due_date);
    return due >= today && due <= limit;
  });
  return { overdue, dueThisWeek, weekTotalCents: dueThisWeek.reduce((sum, bill) => sum + bill.amount_cents, 0) };
}

/** One plain line for the header: what needs attention today, or that everything is fine. */
export function attentionLine(outlook: BillsOutlook): string {
  const parts: string[] = [];
  if (outlook.overdue.length > 0) {
    parts.push(outlook.overdue.length === 1 ? '1 pago vencido' : `${outlook.overdue.length} pagos vencidos`);
  }
  if (outlook.dueThisWeek.length > 0) {
    const count = outlook.dueThisWeek.length;
    parts.push(count === 1 ? '1 pago vence esta semana' : `${count} pagos vencen esta semana`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Todo en orden';
}

/** Whole-percent change of the month's expense versus the previous month; null without a usable base. */
export function expenseChangePct(months: TrendMonth[], month: string, currentCents: number): number | null {
  const previous = months.find((item) => item.month === shiftMonth(month, -1));
  if (!previous || previous.expense_cents <= 0) return null;
  return Math.round(((currentCents - previous.expense_cents) / previous.expense_cents) * 100);
}

/**
 * The month Home should show: the current one when it has any movement, otherwise the
 * latest month in the trend that does (statements usually arrive weeks late).
 */
export function monthToShow(months: TrendMonth[], current: string): string {
  const active = months.filter((item) => item.income_cents > 0 || item.expense_cents > 0);
  if (active.length === 0 || active.some((item) => item.month === current)) return current;
  return active.reduce((latest, item) => (item.month > latest.month ? item : latest)).month;
}

/** Monthly spending in pesos from the first month with activity, labeled like "nov 26". */
export function spendingSeries(months: TrendMonth[]): { label: string; value: number }[] {
  const first = months.findIndex((item) => item.income_cents > 0 || item.expense_cents > 0);
  if (first === -1) return [];
  const short = new Intl.DateTimeFormat('es-MX', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return months.slice(first).map((item) => ({
    label: short.format(new Date(`${item.month}-01T00:00:00Z`)).replace('.', ''),
    value: item.expense_cents / 100,
  }));
}
