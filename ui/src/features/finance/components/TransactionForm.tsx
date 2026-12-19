import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { parseApiError, useFieldErrors, type FieldErrors } from '../../../lib/fieldErrors.tsx';
import { usePutTransactionMutation } from '../hooks/useFinanceApi.ts';
import { BASE_CURRENCY } from '../lib/format.ts';
import type { FinanceAccount, FinanceCategory, FinanceCategoryKind, FinanceTransaction, TransactionPayload } from '../types.ts';

const KIND_LABELS: Record<FinanceCategoryKind, string> = {
  expense: 'Gasto',
  income: 'Ingreso',
  transfer: 'Transferencia',
};

/**
 * Shared field chrome: label above input, 48px minimum tap target, and
 * `:user-invalid`/`:user-valid` so error styling only ever appears after
 * the visitor has actually interacted with the field (blur or submit),
 * never while they are still typing into it for the first time.
 */
const FIELD_CLASS =
  'mt-1.5 h-12 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink outline-none transition focus:border-cobalt/50 [&:user-invalid]:border-status-critical [&:user-invalid]:focus:border-status-critical aria-invalid:border-status-critical';
const LABEL_CLASS = 'block text-xs font-medium text-ink-muted';

/** Where the last used category and account are remembered (ids only, never amounts). */
export const LAST_TRANSACTION_KEY = 'faro.lastTransaction';

/** API field name -> this form's field name, for FastAPI 422 `loc` mapping. */
const API_FIELDS: Record<string, string> = {
  category_id: 'category',
  account_id: 'account',
  amount_cents: 'amount',
  fx_rate_to_base: 'fx',
  occurred_at: 'occurredAt',
};

function readLastTransaction(): { categoryId?: string; accountId?: string } {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LAST_TRANSACTION_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function rememberTransaction(categoryId: string, accountId: string) {
  try {
    window.localStorage.setItem(LAST_TRANSACTION_KEY, JSON.stringify({ categoryId, accountId }));
  } catch {
    // Storage may be unavailable (private mode, quota): remembering is only a convenience.
  }
}

interface TransactionFormProps {
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  /** Present when editing an existing transaction; omit to create a new one. */
  initial?: FinanceTransaction;
  /** Focuses and scrolls the first field after the surrounding drawer settles. */
  autoFocusFirstField?: boolean;
  onSaved: (transaction: FinanceTransaction) => void;
  onCancel?: () => void;
}

/**
 * Manual transaction entry/edit form. `kind` is never a free choice — it is
 * always derived from the selected category's own `kind`, exactly like
 * `ops/finance_bot.py`'s server-side matcher does (`kind=category["kind"]`).
 */
export function TransactionForm({
  categories,
  accounts,
  initial,
  autoFocusFirstField = false,
  onSaved,
  onCancel,
}: TransactionFormProps) {
  const idPrefix = useId();
  const categoryRef = useRef<HTMLSelectElement>(null);
  const fieldErrors = useFieldErrors();
  const [clientId] = useState(() => initial?.client_id ?? crypto.randomUUID());
  const [remembered] = useState(() => (initial ? {} : readLastTransaction()));
  // `null` means "not chosen yet": show the remembered id if it still exists.
  const [categoryChoice, setCategoryChoice] = useState<string | null>(initial?.category_id ?? null);
  const [accountChoice, setAccountChoice] = useState<string | null>(initial?.account_id ?? null);
  const categoryId =
    categoryChoice ?? (categories.some((c) => c.id === remembered.categoryId) ? (remembered.categoryId ?? '') : '');
  const accountId =
    accountChoice ?? (accounts.some((a) => a.id === remembered.accountId) ? (remembered.accountId ?? '') : '');
  const [amount, setAmount] = useState(initial ? String(initial.amount_cents / 100) : '');
  const [fxRate, setFxRate] = useState(initial?.fx_rate_to_base ? String(initial.fx_rate_to_base) : '');
  const [occurredAt, setOccurredAt] = useState(() =>
    toDatetimeLocalValue(initial?.occurred_at ?? new Date().toISOString()),
  );
  const [merchant, setMerchant] = useState(initial?.merchant ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const putTransactionMutation = usePutTransactionMutation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!autoFocusFirstField) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      categoryRef.current?.scrollIntoView?.({ block: 'nearest' });
      categoryRef.current?.focus();
    });
    return () => {
      cancelled = true;
    };
  }, [autoFocusFirstField]);

  const selectedCategory = useMemo(() => categories.find((c) => c.id === categoryId), [categories, categoryId]);
  const selectedAccount = useMemo(() => accounts.find((a) => a.id === accountId), [accounts, accountId]);
  // The currency is never a free choice. A new transaction takes its
  // account's currency; an edit keeps the transaction's own currency (and the
  // account choices below are limited to accounts in it), so saving an edit
  // can never relabel what was recorded.
  const currency = initial ? initial.currency : (selectedAccount?.currency ?? BASE_CURRENCY);
  const isForeign = currency !== BASE_CURRENCY;
  const selectableAccounts = initial
    ? accounts.filter((a) => a.currency === initial.currency || a.id === initial.account_id)
    : accounts;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid: FieldErrors = {};
    if (!selectedCategory) invalid.category = 'Elige una categoría.';
    if (!accountId) invalid.account = 'Elige una cuenta.';
    if (!amount || !(Number(amount) >= 0)) invalid.amount = 'Escribe el monto, en números y sin signo.';
    if (isForeign && !(Number(fxRate) > 0)) {
      invalid.fx = `Escribe el tipo de cambio a ${BASE_CURRENCY}; debe ser mayor que cero.`;
    }
    if (!occurredAt) invalid.occurredAt = 'Elige la fecha y la hora.';
    if (Object.keys(invalid).length > 0 || !selectedCategory) {
      setError(null);
      fieldErrors.fail(invalid);
      return;
    }
    fieldErrors.reset();
    setSaving(true);
    setError(null);
    try {
      const payload: TransactionPayload = {
        client_id: clientId,
        account_id: accountId,
        category_id: selectedCategory.id,
        kind: selectedCategory.kind,
        amount_cents: Math.round(Number(amount) * 100),
        currency,
        ...(isForeign ? { fx_rate_to_base: Number(fxRate) } : {}),
        occurred_at: new Date(occurredAt).toISOString(),
        merchant: merchant || undefined,
        notes: notes || undefined,
        source: 'ui',
      };
      const saved = await putTransactionMutation.mutateAsync(payload);
      rememberTransaction(selectedCategory.id, accountId);
      onSaved(saved);
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar la transacción.', API_FIELDS);
      setError(parsed.message || null);
      fieldErrors.fail(parsed.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <label htmlFor={`${idPrefix}-category`} className={LABEL_CLASS}>
          Categoría
        </label>
        <select
          ref={categoryRef}
          id={`${idPrefix}-category`}
          value={categoryId}
          onChange={(event) => setCategoryChoice(event.target.value)}
          required
          {...fieldErrors.attrs('category')}
          className={FIELD_CLASS}
        >
          <option value="" disabled>
            Elige una categoría
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.emoji ? `${category.emoji} ` : ''}
              {category.name}
            </option>
          ))}
        </select>
        {fieldErrors.message('category')}
        {selectedCategory ? (
          <p className="mt-1.5 text-xs text-ink-muted">
            Tipo: <span className="font-medium text-ink-secondary">{KIND_LABELS[selectedCategory.kind]}</span> (según
            la categoría elegida)
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-account`} className={LABEL_CLASS}>
          Cuenta
        </label>
        <select
          id={`${idPrefix}-account`}
          value={accountId}
          onChange={(event) => setAccountChoice(event.target.value)}
          required
          {...fieldErrors.attrs('account')}
          className={FIELD_CLASS}
        >
          <option value="" disabled>
            Elige una cuenta
          </option>
          {selectableAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} ({account.currency})
            </option>
          ))}
        </select>
        {fieldErrors.message('account')}
        {selectedAccount || initial ? (
          <p className="mt-1.5 text-xs text-ink-muted">
            Moneda: <span className="font-medium text-ink-secondary">{currency}</span> (según la cuenta elegida)
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-amount`} className={LABEL_CLASS}>
          Monto ({currency})
        </label>
        <input
          id={`${idPrefix}-amount`}
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
          {...fieldErrors.attrs('amount')}
          className={`${FIELD_CLASS} text-right`}
        />
        {fieldErrors.message('amount')}
      </div>

      {isForeign ? (
        <div>
          <label htmlFor={`${idPrefix}-fx`} className={LABEL_CLASS}>
            Tipo de cambio a {BASE_CURRENCY}
          </label>
          <input
            id={`${idPrefix}-fx`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={fxRate}
            onChange={(event) => setFxRate(event.target.value)}
            required
            {...fieldErrors.attrs('fx')}
            aria-describedby={[fieldErrors.attrs('fx')['aria-describedby'], `${idPrefix}-fx-hint`].filter(Boolean).join(' ')}
            className={`${FIELD_CLASS} text-right`}
          />
          {fieldErrors.message('fx')}
          <p id={`${idPrefix}-fx-hint`} className="mt-1.5 text-xs text-ink-muted">
            Cuántos {BASE_CURRENCY} vale 1 {currency}. Los totales de finanzas se calculan en {BASE_CURRENCY}.
          </p>
        </div>
      ) : null}

      <div>
        <label htmlFor={`${idPrefix}-occurred-at`} className={LABEL_CLASS}>
          Fecha y hora
        </label>
        <input
          id={`${idPrefix}-occurred-at`}
          type="datetime-local"
          value={occurredAt}
          onChange={(event) => setOccurredAt(event.target.value)}
          required
          {...fieldErrors.attrs('occurredAt')}
          className={FIELD_CLASS}
        />
        {fieldErrors.message('occurredAt')}
      </div>

      <div>
        <label htmlFor={`${idPrefix}-merchant`} className={LABEL_CLASS}>
          Comercio (opcional)
        </label>
        <input
          id={`${idPrefix}-merchant`}
          type="text"
          value={merchant}
          onChange={(event) => setMerchant(event.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div>
        <label htmlFor={`${idPrefix}-notes`} className={LABEL_CLASS}>
          Notas (opcional)
        </label>
        <textarea
          id={`${idPrefix}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          className="mt-1.5 min-h-12 w-full rounded-lg border border-hairline bg-canvas px-3 py-2.5 text-sm text-ink outline-none transition focus:border-cobalt/50"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-status-critical">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-12 flex-1 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? 'Guardando' : initial ? 'Guardar cambios' : 'Agregar transacción'}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-12 items-center justify-center rounded-lg border border-hairline px-4 text-sm text-ink-secondary transition hover:bg-surface-2"
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
