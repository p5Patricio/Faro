import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { IconAlertTriangle, IconListCheck } from '@tabler/icons-react';
import { HorizontalBarChart, type HorizontalBarDatum } from '../../../components/charts/HorizontalBarChart.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { SkeletonTable } from '../../../components/ui/Skeleton.tsx';
import { cn } from '../../../lib/cn.ts';
import { parseApiError, useFieldErrors, type FieldErrors } from '../../../lib/fieldErrors.tsx';
import { BASE_CURRENCY, formatCents } from '../lib/format.ts';
import { usePutBudgetMutation } from '../hooks/useFinanceApi.ts';
import type { BreakdownBucket, CategoryBreakdownRow, FinanceCategory } from '../types.ts';

/**
 * Slug -> categorical CSS color token. Fixed order, validated against
 * `--color-surface` (see `ui/src/index.css`). A slug with no explicit
 * mapping (e.g. a future category) falls back to a neutral ink tone
 * rather than guessing a hue.
 */
const CATEGORY_BAR_COLOR: Record<string, string> = {
  vivienda: 'var(--color-cat-vivienda)',
  alimentacion: 'var(--color-cat-alimentacion)',
  transporte: 'var(--color-cat-transporte)',
  servicios: 'var(--color-cat-servicios)',
  salud: 'var(--color-cat-salud)',
  'educacion-hijos': 'var(--color-cat-educacion)',
  'gastos-personales': 'var(--color-cat-personales)',
  entretenimiento: 'var(--color-cat-entretenimiento)',
  ropa: 'var(--color-cat-ropa)',
  'ahorro-inversion': 'var(--color-cat-ahorro)',
};
const FALLBACK_BAR_COLOR = 'var(--color-ink-muted)';

const BUCKET_LABEL: Record<BreakdownBucket, string> = {
  necesidad: 'Necesidad',
  deseo: 'Deseo',
  ahorro_inversion: 'Ahorro e inversión',
  sin_categoria: 'Sin clasificar',
};

interface CategoryBreakdownPanelProps {
  /** The month's spend by category (from `/summary`); the rows add up to the month's total expense. */
  breakdown: CategoryBreakdownRow[];
  /** Feeds the budget form's category picker. */
  categories: FinanceCategory[];
  month: string;
  loading?: boolean;
  error?: string | null;
  onSaved: () => void;
}

/**
 * The month's spend by category: budgeted categories keep their budget bar,
 * unbudgeted ones show their actual spend, and the "Sin categoría" row holds
 * what no category claims -- so nothing the month spent goes missing from the
 * list. Also an inline form to set a limit.
 */
const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';

export function CategoryBreakdownPanel({
  breakdown,
  categories,
  month,
  loading,
  error,
  onSaved,
}: CategoryBreakdownPanelProps) {
  const budgetSelectRef = useRef<HTMLSelectElement>(null);
  const focusBudgetForm = () => {
    budgetSelectRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    budgetSelectRef.current?.focus();
  };
  const totalCents = breakdown.reduce((sum, row) => sum + row.actual_cents, 0);
  const chartData: HorizontalBarDatum[] = breakdown.map((row) => {
    const budget = row.budget_cents;
    const hasBudget = budget !== null;
    // A budget of zero is a budget: any spend against it is over the limit.
    const over = hasBudget && row.actual_cents > budget;
    const baseColor = (row.slug ? CATEGORY_BAR_COLOR[row.slug] : undefined) ?? FALLBACK_BAR_COLOR;
    return {
      key: row.category_id ?? 'sin-categoria',
      label: row.category_name,
      value: row.actual_cents,
      formattedValue: formatCents(row.actual_cents, BASE_CURRENCY),
      targetValue: budget ?? undefined,
      color: over ? 'var(--color-status-critical)' : baseColor,
      labelNode: (
        <div className="flex items-center gap-2.5">
          <span className="shrink-0 text-lg" aria-hidden="true">
            {row.emoji ?? '•'}
          </span>
          <div className="min-w-0">
            <span className="text-sm font-medium text-ink">{row.category_name}</span>{' '}
            {/* The "Sin categoría" row is already "unclassified"; a label would only repeat it. */}
            {row.category_id !== null ? (
              <span className="text-xs text-ink-muted">· {BUCKET_LABEL[row.bucket]}</span>
            ) : null}
          </div>
        </div>
      ),
      metaNode: (
        <div className="text-right text-[13px] font-medium">
          <span className={cn('block tabular-nums', over ? 'text-status-critical' : 'text-ink')}>
            {formatCents(row.actual_cents, BASE_CURRENCY)}
          </span>
          {hasBudget ? (
            <span className="block text-xs font-normal tabular-nums text-ink-muted">
              de {formatCents(budget, BASE_CURRENCY)}
            </span>
          ) : (
            <span className="block text-xs font-normal text-ink-muted">Sin presupuesto</span>
          )}
          {over ? (
            <span className="flex items-center justify-end gap-1 text-xs font-medium text-status-critical">
              <IconAlertTriangle aria-hidden="true" size={12} stroke={1.75} className="shrink-0" />
              Excedido
            </span>
          ) : null}
        </div>
      ),
    };
  });

  return (
    <Panel title="Categorías y presupuesto" icon={<IconListCheck aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)] xl:items-start">
        <div>
          {error ? (
            <EmptyState
              variant="error"
              icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
              title="No se pudo cargar el desglose por categoría"
            />
          ) : loading && breakdown.length === 0 ? (
            <SkeletonTable rows={4} />
          ) : breakdown.length === 0 ? (
            <EmptyState
              icon={<IconListCheck aria-hidden="true" size={24} stroke={1.75} />}
              title="Sin gastos ni presupuestos este mes"
              hint="Registra gastos para ver su desglose por categoría, o define un límite con el formulario de abajo."
              action={
                <button type="button" onClick={focusBudgetForm} className={ACTION_BUTTON_CLASS}>
                  Definir presupuesto
                </button>
              }
            />
          ) : (
            <div className="flex flex-col">
              <HorizontalBarChart
                data={chartData}
                ariaLabel={`Gasto por categoría del mes ${month}`}
                formatTick={(cents) => formatCents(Math.round(cents), BASE_CURRENCY)}
              />
              <div className="flex items-baseline justify-between gap-3 border-t border-hairline pt-2.5 text-sm">
                <span className="font-medium text-ink">
                  Total de gastos del mes <span className="text-xs font-normal text-ink-muted">(incluye lo ahorrado)</span>
                </span>
                <span className="font-semibold tabular-nums text-ink">{formatCents(totalCents, BASE_CURRENCY)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-hairline/60 pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
          <BudgetForm categories={categories} month={month} onSaved={onSaved} categoryRef={budgetSelectRef} />
        </div>
      </div>
    </Panel>
  );
}

const BUDGET_API_FIELDS = { category_id: 'category', limit_cents: 'limit', percent_of_income: 'percent' };

function BudgetForm({
  categories,
  month,
  onSaved,
  categoryRef,
}: {
  categories: FinanceCategory[];
  month: string;
  onSaved: () => void;
  categoryRef: RefObject<HTMLSelectElement | null>;
}) {
  const putBudgetMutation = usePutBudgetMutation();
  const f = useFieldErrors();
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [percentOfIncome, setPercentOfIncome] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid: FieldErrors = {};
    if (!categoryId) invalid.category = 'Elige una categoría.';
    if (!limit || !(Number(limit) >= 0)) invalid.limit = 'Escribe el límite mensual en números.';
    if (percentOfIncome && !(Number(percentOfIncome) >= 0 && Number(percentOfIncome) <= 100)) {
      invalid.percent = 'Escribe un porcentaje entre 0 y 100.';
    }
    if (Object.keys(invalid).length > 0) {
      setStatus(null);
      f.fail(invalid);
      return;
    }
    f.reset();
    setSaving(true);
    setStatus(null);
    try {
      await putBudgetMutation.mutateAsync({
        category_id: categoryId,
        period_month: `${month}-01`,
        limit_cents: Math.round(Number(limit) * 100),
        percent_of_income: percentOfIncome ? Number(percentOfIncome) : undefined,
        // Budgets are base-currency only in v1; the API rejects anything else.
        currency: BASE_CURRENCY,
      });
      setStatus('Presupuesto guardado.');
      setLimit('');
      setPercentOfIncome('');
      onSaved();
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar el presupuesto.', BUDGET_API_FIELDS);
      setStatus(parsed.message || null);
      f.fail(parsed.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-5 sm:items-end xl:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="block text-xs text-ink-muted">
          Categoría
        <select
          {...f.attrs('category')}
          ref={categoryRef}
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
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
        </label>
        {f.message('category')}
      </div>

      <div>
        <label className="block text-xs text-ink-muted">
          Límite mensual
        <input
          {...f.attrs('limit')}
          type="number"
          min="0"
          step="0.01"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          required
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('limit')}
      </div>

      <div>
        <label className="block text-xs text-ink-muted">
          % del ingreso
        <input
          {...f.attrs('percent')}
          type="number"
          min="0"
          max="100"
          step="1"
          value={percentOfIncome}
          onChange={(event) => setPercentOfIncome(event.target.value)}
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
        />
        </label>
        {f.message('percent')}
      </div>

      <label className="block text-xs text-ink-muted">
        Moneda
        <input
          type="text"
          value={BASE_CURRENCY}
          readOnly
          className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm uppercase text-ink-muted outline-none"
        />
      </label>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex h-9 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-5 xl:col-span-2"
      >
        {saving ? 'Guardando' : 'Guardar presupuesto'}
      </button>

      {status ? <p role="status" className="text-xs text-ink-muted sm:col-span-5 xl:col-span-2">{status}</p> : null}
    </form>
  );
}
