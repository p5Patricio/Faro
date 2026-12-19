import { useMemo, useState } from 'react';
import { IconAlertTriangle, IconPencil, IconReceipt, IconTrash } from '@tabler/icons-react';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { SkeletonTable } from '../../../components/ui/Skeleton.tsx';
import { Drawer } from '../../../components/ui/Drawer.tsx';
import { useToast } from '../../../components/ui/Toast.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { cn } from '../../../lib/cn.ts';
import { formatCents, formatShortDate } from '../lib/format.ts';
import { usePutCategoryRuleMutation, usePutTransactionMutation } from '../hooks/useFinanceApi.ts';
import { TransactionForm } from './TransactionForm.tsx';
import type { FinanceAccount, FinanceCategory, FinanceTransaction } from '../types.ts';

/**
 * State-aware sticky header, per modern-web-guidance's `scroll-state`
 * container-query pattern: `container-type: scroll-state` on the sticky
 * `<thead>` wrapper lets `@container ... scroll-state(stuck: top)` swap
 * the header's background/shadow only while it is actually pinned. A
 * browser without support just keeps a plain `position: sticky` header
 * with no visual state change -- a graceful no-op, not a broken one.
 */
const TX_TABLE_STYLE = `
  .finance-tx-thead {
    position: sticky;
    inset-block-start: 0;
    container-type: scroll-state;
    container-name: finance-tx-head;
  }
  .finance-tx-thead th {
    transition: background-color 0.2s ease, box-shadow 0.2s ease;
  }
  @container finance-tx-head scroll-state(stuck: top) {
    .finance-tx-thead th {
      background: var(--color-surface-2);
      box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
    }
  }
`;

const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus-ring touch-target';

interface TransactionsPanelProps {
  transactions: FinanceTransaction[];
  categories: FinanceCategory[];
  accounts: FinanceAccount[];
  loading?: boolean;
  error?: string | null;
  onChanged: () => void;
  onAddTransaction?: () => void;
}

/** Recent transactions for the month, with edit and soft-delete affordances. */
export function TransactionsPanel({
  transactions,
  categories,
  accounts,
  loading,
  error,
  onChanged,
  onAddTransaction,
}: TransactionsPanelProps) {
  const putTransactionMutation = usePutTransactionMutation();
  const toast = useToast();
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  // Rows removed from the list right away; the real soft-delete is sent when the undo toast expires.
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const ruleMutation = usePutCategoryRuleMutation();
  const [learned, setLearned] = useState<{ merchant: string; categoryId: string; kind: FinanceTransaction['kind'] } | null>(null);
  const [ruleResult, setRuleResult] = useState<string | null>(null);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const visibleTransactions = useMemo(
    () => transactions.filter((row) => !hiddenIds.has(row.id)),
    [transactions, hiddenIds],
  );

  const setHidden = (id: string, hidden: boolean) =>
    setHiddenIds((current) => {
      const next = new Set(current);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });

  const commitDelete = async (transaction: FinanceTransaction) => {
    try {
      await putTransactionMutation.mutateAsync({
        client_id: transaction.client_id,
        account_id: transaction.account_id,
        category_id: transaction.category_id ?? undefined,
        kind: transaction.kind,
        amount_cents: transaction.amount_cents,
        currency: transaction.currency,
        occurred_at: transaction.occurred_at,
        merchant: transaction.merchant ?? undefined,
        notes: transaction.notes ?? undefined,
        source: 'ui',
        deleted_at: new Date().toISOString(),
      });
      onChanged();
    } catch (caught) {
      setHidden(transaction.id, false);
      setActionError(apiErrorDetail(caught, 'No se pudo eliminar el movimiento. Inténtalo de nuevo.'));
    }
  };

  const assignCategory = async (transaction: FinanceTransaction, categoryId: string) => {
    setActionError(null);
    setRuleResult(null);
    try {
      await putTransactionMutation.mutateAsync({
        client_id: transaction.client_id,
        account_id: transaction.account_id,
        category_id: categoryId,
        kind: transaction.kind,
        amount_cents: transaction.amount_cents,
        currency: transaction.currency,
        occurred_at: transaction.occurred_at,
        merchant: transaction.merchant ?? undefined,
        notes: transaction.notes ?? undefined,
        source: 'ui',
      });
      setLearned(transaction.merchant ? { merchant: transaction.merchant, categoryId, kind: transaction.kind } : null);
      onChanged();
    } catch (caught) {
      setActionError(apiErrorDetail(caught, 'No se pudo guardar la categoría. Inténtalo de nuevo.'));
    }
  };

  const applyToSimilar = async () => {
    if (!learned) return;
    try {
      const result = await ruleMutation.mutateAsync({ pattern: learned.merchant, category_id: learned.categoryId, kind: learned.kind });
      setRuleResult(`Se ordenaron ${result.categorized} movimientos parecidos.`);
      setLearned(null);
    } catch (caught) {
      setActionError(apiErrorDetail(caught, 'No se pudo aplicar a movimientos parecidos.'));
    }
  };

  const softDelete = (transaction: FinanceTransaction) => {
    setActionError(null);
    setHidden(transaction.id, true);
    toast.notify({
      message: 'Eliminado',
      action: { label: 'Deshacer', onAction: () => setHidden(transaction.id, false) },
      onExpire: () => void commitDelete(transaction),
    });
  };

  return (
    <Panel title="Movimientos del mes" icon={<IconReceipt aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}>
      <style>{TX_TABLE_STYLE}</style>

      {error ? (
        <EmptyState
          variant="error"
          icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
          title="No se pudieron cargar los movimientos"
        />
      ) : loading && visibleTransactions.length === 0 ? (
        <SkeletonTable rows={5} />
      ) : visibleTransactions.length === 0 ? (
        <EmptyState
          icon={<IconReceipt aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin movimientos este mes"
          hint="Usa “Registrar gasto” para empezar a registrar tus finanzas."
          action={
            onAddTransaction ? (
              <button type="button" onClick={onAddTransaction} className={ACTION_BUTTON_CLASS}>
                Registrar gasto
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="max-h-[420px] overflow-auto rounded-xl border border-hairline [overflow-anchor:none] xl:max-h-[65vh]">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Movimientos del mes</caption>
            <thead className="finance-tx-thead">
              <tr className="border-b border-hairline bg-surface text-left text-[11px] uppercase tracking-wide text-ink-muted">
                <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-semibold">
                  Fecha
                </th>
                <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-semibold">
                  Categoría
                </th>
                <th scope="col" className="hidden whitespace-nowrap px-3.5 py-2.5 font-semibold md:table-cell">
                  Cuenta
                </th>
                <th scope="col" className="hidden whitespace-nowrap px-3.5 py-2.5 font-semibold md:table-cell">
                  Comercio
                </th>
                <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">
                  Monto
                </th>
                <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/60">
              {visibleTransactions.map((row) => {
                const category = row.category_id ? categoryById.get(row.category_id) : undefined;
                return (
                  <tr key={row.id} className="transition-colors hover:bg-surface-2/60">
                    <td className="whitespace-nowrap px-3.5 py-3 text-ink-secondary">{formatShortDate(row.occurred_at)}</td>
                    <td className="px-3.5 py-3">
                      {category || row.kind === 'transfer' ? (
                        <span className="flex items-center gap-1.5 text-ink">
                          {category?.emoji ? <span aria-hidden="true">{category.emoji}</span> : null}
                          {category?.name ?? 'Sin categoría'}
                        </span>
                      ) : (
                        <select
                          aria-label={`Categoría de ${row.merchant ?? 'movimiento'}`}
                          value=""
                          onChange={(event) => event.target.value && void assignCategory(row, event.target.value)}
                          className="focus-ring max-w-40 rounded-md border border-hairline bg-surface px-2 py-1 text-sm text-ink-secondary"
                        >
                          <option value="">Elegir categoría</option>
                          {categories
                            .filter((item) => item.kind === row.kind)
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </td>
                    <td className="hidden px-3.5 py-3 text-ink-secondary md:table-cell">
                      {accountById.get(row.account_id)?.name ?? 'Cuenta sin nombre'}
                    </td>
                    <td className="hidden px-3.5 py-3 text-ink-secondary md:table-cell">{row.merchant || '—'}</td>
                    <td
                      className={cn(
                        'whitespace-nowrap px-3.5 py-3 text-right font-medium tabular-nums',
                        row.kind === 'income'
                          ? 'text-status-good'
                          : row.kind === 'expense'
                            ? 'text-status-critical'
                            : 'text-ink',
                      )}
                    >
                      {formatCents(row.amount_cents, row.currency)}
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <IconButton
                          onClick={() => setEditing(row)}
                          className="touch-target h-8 w-8 rounded-md border-0 bg-transparent text-ink-muted hover:border-0 hover:bg-surface-2 hover:text-ink-secondary"
                          aria-label={`Editar movimiento ${row.merchant ?? row.id}`}
                          tooltip="Editar movimiento"
                          side="top"
                          icon={<IconPencil aria-hidden="true" size={14} stroke={1.75} />}
                        />
                        <IconButton
                          onClick={() => softDelete(row)}
                          className="touch-target h-8 w-8 rounded-md border-0 bg-transparent text-ink-muted hover:border-0 hover:bg-status-critical/10 hover:text-status-critical"
                          aria-label={`Eliminar movimiento ${row.merchant ?? row.id}`}
                          tooltip="Eliminar movimiento"
                          side="top"
                          icon={<IconTrash aria-hidden="true" size={14} stroke={1.75} />}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {learned ? (
        <p className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-secondary">
          Guardado. ¿Hay más de «{learned.merchant}»?
          <button type="button" onClick={() => void applyToSimilar()} disabled={ruleMutation.isPending} className={ACTION_BUTTON_CLASS}>
            Aplicar a movimientos parecidos
          </button>
        </p>
      ) : null}
      {ruleResult ? (
        <p role="status" className="mt-3 text-sm text-status-good">
          {ruleResult}
        </p>
      ) : null}

      {actionError ? (
        <p role="alert" className="mt-3 text-xs text-status-critical">
          {actionError}
        </p>
      ) : null}

      <Drawer open={editing !== null} onClose={() => setEditing(null)} title="Editar transacción">
        {editing ? (
          <TransactionForm
            categories={categories}
            accounts={accounts}
            initial={editing}
            onSaved={() => {
              setEditing(null);
              onChanged();
            }}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Drawer>
    </Panel>
  );
}
