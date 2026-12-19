import { useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { IconAlertTriangle, IconCircleCheck, IconPlayerTrackNext, IconRepeat } from '@tabler/icons-react';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { SkeletonTable } from '../../../components/ui/Skeleton.tsx';
import { cn } from '../../../lib/cn.ts';
import { parseApiError, useFieldErrors, type FieldErrors } from '../../../lib/fieldErrors.tsx';
import { BASE_CURRENCY, formatCents, parseDateValue } from '../lib/format.ts';
import { usePutRecurringBillMutation, usePutRecurringBillPaymentMutation } from '../hooks/useFinanceApi.ts';
import type {
  BillFrequency,
  FinanceAccount,
  FinanceCategory,
  RecurringBill,
  RecurringBillPaymentStatus,
} from '../types.ts';

const FREQUENCY_LABELS: Record<BillFrequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
  bimonthly: 'Bimestral',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
};

interface RecurringBillsPanelProps {
  bills: RecurringBill[];
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  loading?: boolean;
  error?: string | null;
  // May return a promise: the row's actions stay disabled until it settles, so
  // an already-settled occurrence is not shown as actionable while the list refreshes.
  onChanged: () => void | Promise<unknown>;
}

/**
 * Recurring bills as understated rows: the next due date plus a relative
 * "vence en N días" line, gray by default and `--color-status-warning` inside
 * the bill's own `reminder_days_before` window. An overdue bill says so in
 * text with an icon (never color alone) and how many days late it is. Never a
 * traffic-light status pill.
 */
const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';

export function RecurringBillsPanel({
  bills,
  categories,
  accounts,
  loading,
  error,
  onChanged,
}: RecurringBillsPanelProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const focusBillForm = () => {
    nameInputRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    nameInputRef.current?.focus();
  };
  const paymentMutation = usePutRecurringBillPaymentMutation();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const settle = async (bill: RecurringBill, status: Exclude<RecurringBillPaymentStatus, 'pending'>) => {
    if (!bill.next_due_date) return;
    setBusyId(bill.id);
    setActionError(null);
    try {
      await paymentMutation.mutateAsync({ bill_id: bill.id, due_date: bill.next_due_date, status });
      await onChanged();
    } catch {
      setActionError(
        status === 'paid'
          ? `No se pudo marcar «${bill.name}» como pagado.`
          : `No se pudo omitir el pago de «${bill.name}».`,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel title="Pagos recurrentes" icon={<IconRepeat aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,1fr)] xl:items-start">
        <div>
          {error ? (
            <EmptyState
              variant="error"
              icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
              title="No se pudieron cargar los pagos recurrentes"
            />
          ) : loading && bills.length === 0 ? (
            <SkeletonTable rows={4} />
          ) : bills.length === 0 ? (
            <EmptyState
              icon={<IconRepeat aria-hidden="true" size={24} stroke={1.75} />}
              title="Sin pagos recurrentes registrados"
              hint="Agrega tus suscripciones y pagos fijos con el formulario de abajo."
              action={
                <button type="button" onClick={focusBillForm} className={ACTION_BUTTON_CLASS}>
                  + Nuevo pago recurrente
                </button>
              }
            />
          ) : (
            <div className="flex flex-col">
              {bills.map((bill) => (
                <BillRow
                  key={bill.id}
                  bill={bill}
                  category={bill.category_id ? categoryById.get(bill.category_id) : undefined}
                  busy={busyId === bill.id}
                  onMarkPaid={() => settle(bill, 'paid')}
                  onSkip={() => settle(bill, 'skipped')}
                />
              ))}
            </div>
          )}

          {actionError ? (
            <p role="alert" className="mt-3 text-xs text-status-critical">
              {actionError}
            </p>
          ) : null}
        </div>

        <div className="border-t border-hairline/60 pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
          <RecurringBillForm categories={categories} accounts={accounts} onSaved={onChanged} nameInputRef={nameInputRef} />
        </div>
      </div>
    </Panel>
  );
}

function BillRow({
  bill,
  category,
  busy,
  onMarkPaid,
  onSkip,
}: {
  bill: RecurringBill;
  category?: FinanceCategory;
  busy: boolean;
  onMarkPaid: () => void;
  onSkip: () => void;
}) {
  const due = describeDue(bill);
  const canSettle = bill.next_status === 'pending' && Boolean(bill.next_due_date);

  return (
    <div className="flex items-center gap-3 border-b border-hairline/60 py-2.5 last:border-b-0">
      <span
        className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-surface-2 text-[15px]"
        aria-hidden="true"
      >
        {category?.emoji ?? '🔁'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium text-ink">{bill.name}</p>
        <p
          className={cn(
            'flex items-center gap-1 text-xs',
            due.tone === 'overdue' && 'font-medium text-status-critical',
            due.tone === 'soon' && 'text-status-warning',
            due.tone === 'calm' && 'text-ink-muted',
          )}
        >
          {due.tone === 'overdue' ? <IconAlertTriangle aria-hidden="true" size={14} stroke={1.75} className="shrink-0" /> : null}
          <span>{due.text}</span>
        </p>
      </div>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">
        {formatCents(bill.amount_cents, bill.currency)}
      </span>
      {canSettle ? (
        <>
          <IconButton
            onClick={onMarkPaid}
            disabled={busy}
            aria-label={`Marcar ${bill.name} como pagado`}
            tooltip="Marcar como pagado"
            side="top"
            className="h-8 w-8 shrink-0 rounded-md border-0 bg-transparent text-ink-muted hover:border-0 hover:bg-surface-2 hover:text-status-good"
            icon={<IconCircleCheck aria-hidden="true" size={16} stroke={1.75} />}
          />
          <IconButton
            onClick={onSkip}
            disabled={busy}
            aria-label={`Omitir el pago de ${bill.name}`}
            tooltip="Omitir este pago"
            side="top"
            className="h-8 w-8 shrink-0 rounded-md border-0 bg-transparent text-ink-muted hover:border-0 hover:bg-surface-2 hover:text-ink"
            icon={<IconPlayerTrackNext aria-hidden="true" size={16} stroke={1.75} />}
          />
        </>
      ) : null}
    </div>
  );
}

type DueTone = 'overdue' | 'soon' | 'calm';

/**
 * Next-due line for a bill. The API gives every active bill a pending
 * occurrence, so a missing date only happens for a deactivated bill (or a
 * response that cannot be trusted) and never reads as "nothing pending".
 */
function describeDue(bill: RecurringBill): { text: string; tone: DueTone } {
  if (bill.next_status === 'paid') return { text: 'Pagado', tone: 'calm' };
  if (bill.next_status === 'skipped') return { text: 'Omitido', tone: 'calm' };
  if (!bill.next_due_date) {
    return { text: bill.is_active ? 'Próximo vencimiento no disponible' : 'Inactivo', tone: 'calm' };
  }

  const days = daysUntil(bill.next_due_date);
  const date = formatDueDate(bill.next_due_date);
  if (days < 0) {
    const late = Math.abs(days);
    return { text: `Vencido hace ${late} día${late === 1 ? '' : 's'} · ${date}`, tone: 'overdue' };
  }

  const tone: DueTone = days <= bill.reminder_days_before ? 'soon' : 'calm';
  if (days === 0) return { text: `Vence hoy · ${date}`, tone };
  if (days === 1) return { text: `Vence mañana · ${date}`, tone };
  return { text: `Vence en ${days} días · ${date}`, tone };
}

function daysUntil(dateOnly: string): number {
  const due = parseDateValue(dateOnly);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

// A date-only string is a calendar day, not an instant: `parseDateValue` reads it
// as a LOCAL date (like `daysUntil`) so it never renders a day early in UTC-negative zones.
function formatDueDate(dateOnly: string): string {
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    parseDateValue(dateOnly),
  );
}

const BILL_API_FIELDS = {
  name: 'name',
  amount_cents: 'amount',
  anchor_due_date: 'date',
  reminder_days_before: 'reminder',
};

function RecurringBillForm({
  categories,
  accounts,
  onSaved,
  nameInputRef,
}: {
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  onSaved: () => void;
  nameInputRef: RefObject<HTMLInputElement | null>;
}) {
  const billMutation = usePutRecurringBillMutation();
  const f = useFieldErrors();
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<BillFrequency>('monthly');
  const [anchorDueDate, setAnchorDueDate] = useState('');
  const [reminderDays, setReminderDays] = useState('3');
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid: FieldErrors = {};
    if (!name.trim()) invalid.name = 'Ponle un nombre al pago.';
    if (!amount || !(Number(amount) > 0)) invalid.amount = 'Escribe un monto mayor que cero.';
    if (!anchorDueDate) invalid.date = 'Elige la fecha del primer vencimiento.';
    if (reminderDays && !(Number(reminderDays) >= 0)) invalid.reminder = 'Escribe los días de aviso en números, sin signo.';
    if (Object.keys(invalid).length > 0) {
      setStatus(null);
      f.fail(invalid);
      return;
    }
    f.reset();
    setSaving(true);
    setStatus(null);
    try {
      await billMutation.mutateAsync({
        name: name.trim(),
        category_id: categoryId || undefined,
        account_id: accountId || undefined,
        amount_cents: Math.round(Number(amount) * 100),
        // Bills are base-currency only in v1; the API rejects anything else.
        currency: BASE_CURRENCY,
        frequency,
        anchor_due_date: anchorDueDate,
        reminder_days_before: Number(reminderDays) || 0,
        is_active: isActive,
        notes: notes || undefined,
      });
      setStatus('Pago recurrente guardado.');
      setName('');
      setAmount('');
      setAnchorDueDate('');
      setNotes('');
      onSaved();
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar el pago recurrente.', BILL_API_FIELDS);
      setStatus(parsed.message || null);
      f.fail(parsed.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="block text-xs text-ink-muted">
          Nombre
        <input
          {...f.attrs('name')}
          ref={nameInputRef}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          placeholder="Netflix, renta, gimnasio..."
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('name')}
      </div>

      <div>
        <label className="block text-xs text-ink-muted">
          Monto
        <input
          {...f.attrs('amount')}
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('amount')}
      </div>

      <label className="block text-xs text-ink-muted">
        Categoría (opcional)
        <select
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        >
          <option value="">Sin categoría</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.emoji ? `${category.emoji} ` : ''}
              {category.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-xs text-ink-muted">
        Cuenta (opcional)
        <select
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        >
          <option value="">Sin cuenta</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-xs text-ink-muted">
        Moneda
        <input
          type="text"
          value={BASE_CURRENCY}
          readOnly
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm uppercase text-ink-muted outline-none"
        />
      </label>

      <label className="block text-xs text-ink-muted">
        Frecuencia
        <select
          value={frequency}
          onChange={(event) => setFrequency(event.target.value as BillFrequency)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        >
          {(Object.keys(FREQUENCY_LABELS) as BillFrequency[]).map((key) => (
            <option key={key} value={key}>
              {FREQUENCY_LABELS[key]}
            </option>
          ))}
        </select>
      </label>

      <div>
        <label className="block text-xs text-ink-muted">
          Primer vencimiento
        <input
          {...f.attrs('date')}
          type="date"
          value={anchorDueDate}
          onChange={(event) => setAnchorDueDate(event.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('date')}
      </div>

      <div>
        <label className="block text-xs text-ink-muted">
          Recordar (días antes)
        <input
          {...f.attrs('reminder')}
          type="number"
          min="0"
          value={reminderDays}
          onChange={(event) => setReminderDays(event.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('reminder')}
      </div>

      <label className="flex items-center gap-2 self-end text-sm text-ink-secondary">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
          className="h-4 w-4 accent-cobalt"
        />
        Activo
      </label>

      <label className="block text-xs text-ink-muted sm:col-span-3 xl:col-span-2">
        Notas (opcional)
        <input
          type="text"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
      </label>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex h-9 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-3 xl:col-span-2"
      >
        {saving ? 'Guardando' : 'Guardar pago recurrente'}
      </button>

      {status ? <p role="status" className="text-xs text-ink-muted sm:col-span-3 xl:col-span-2">{status}</p> : null}
    </form>
  );
}
