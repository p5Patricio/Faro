import { Fragment, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { IconAlertTriangle, IconBuildingBank, IconInfoCircle, IconPlus, IconTrash } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { AreaChart, type AreaChartDatum } from '../../../components/charts/AreaChart.tsx';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { cn } from '../../../lib/cn.ts';
import { parseApiError, useFieldErrors, type FieldErrors } from '../../../lib/fieldErrors.tsx';
import {
  BASE_CURRENCY,
  SELECTABLE_CURRENCIES,
  formatCents,
  formatDateOnly,
  formatShortDate,
  parseDateValue,
} from '../lib/format.ts';
import { defaultIsLiquid, isLiquidityUnclassified } from '../lib/liquidity.ts';
import { usePutNetWorthSnapshotMutation } from '../hooks/useFinanceApi.ts';
import type { NetWorthItem, NetWorthSnapshot } from '../types.ts';

interface NetWorthPanelProps {
  snapshots: NetWorthSnapshot[];
  loading?: boolean;
  error?: string | null;
  onSaved: () => void;
}

const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';

/** Net-worth trend sparkline, latest breakdown, and a new-snapshot form. */
export function NetWorthPanel({ snapshots, loading, error, onSaved }: NetWorthPanelProps) {
  const firstConceptRef = useRef<HTMLInputElement>(null);
  const focusNetWorthForm = () => {
    firstConceptRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    firstConceptRef.current?.focus();
  };
  const latest = snapshots[0];
  const previous = snapshots[1];
  const delta = latest && previous ? latest.net_worth_cents - previous.net_worth_cents : null;
  const liquidityUnclassified = latest ? isLiquidityUnclassified(latest) : false;

  return (
    <Panel title="Patrimonio" icon={<IconBuildingBank aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}>
      {error ? (
        <EmptyState
          variant="error"
          icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
          title="No se pudieron cargar los patrimonios"
        />
      ) : loading && snapshots.length === 0 ? (
        <SkeletonLines rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] xl:items-start">
          <div>
            {snapshots.length === 0 ? (
              <EmptyState
                icon={<IconBuildingBank aria-hidden="true" size={24} stroke={1.75} />}
                title="Aún no has registrado tu patrimonio"
                hint="Registra tu primer corte de activos y pasivos con el formulario de esta sección."
                action={
                  <button type="button" onClick={focusNetWorthForm} className={ACTION_BUTTON_CLASS}>
                    Registrar patrimonio
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.3fr_1fr] xl:grid-cols-1 2xl:grid-cols-[1.2fr_1fr]">
                <div className="rounded-2xl border border-hairline bg-surface p-5">
                  <h3 className="text-[13px] font-semibold tracking-wide text-ink-secondary">
                    Tendencia · últimos {snapshots.length} {snapshots.length === 1 ? 'corte' : 'cortes'}
                  </h3>
                  {/* Snapshot totals are sums of BASE amounts, whatever currencies the items are in. */}
                  <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
                    <div>
                      <p className="text-xs text-ink-muted">Patrimonio neto</p>
                      <p className="font-display mt-1 text-[28px] leading-none tabular-nums text-ink">
                        {formatCents(latest.net_worth_cents, BASE_CURRENCY)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-muted">Activos líquidos</p>
                      <p className="font-display mt-1 text-[28px] leading-none tabular-nums text-ink">
                        {liquidityUnclassified || latest.liquid_assets_cents == null
                          ? 'Sin clasificar'
                          : formatCents(latest.liquid_assets_cents, BASE_CURRENCY)}
                      </p>
                    </div>
                  </div>
                  {liquidityUnclassified ? (
                    <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-secondary">
                      <IconInfoCircle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0" />
                      <span className="max-w-[70ch]">{liquidityNotice(latest)}</span>
                    </p>
                  ) : null}
                  {delta != null && previous ? (
                    <p
                      className={cn(
                        'mt-1 text-[13px] font-medium',
                        delta >= 0 ? 'text-status-good' : 'text-status-critical',
                      )}
                    >
                      {delta >= 0 ? '↑' : '↓'} {formatCents(Math.abs(delta), BASE_CURRENCY)} vs.{' '}
                      {formatMonthName(previous.snapshot_date)}
                    </p>
                  ) : null}
                  <div className="mt-4">
                    <NetWorthSparkline snapshots={snapshots} />
                  </div>
                </div>

                <div className="rounded-2xl border border-hairline bg-surface p-5">
                  <h3 className="text-[13px] font-semibold tracking-wide text-ink-secondary">
                    Corte del {formatShortDate(latest.snapshot_date)}
                  </h3>
                  <div className="mt-3 flex flex-col">
                    {latest.items.map((item, index) => (
                      <NetWorthItemRow key={`${item.label}-${index}`} item={item} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-hairline/60 pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
            <NetWorthForm onSaved={onSaved} firstConceptRef={firstConceptRef} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function NetWorthItemRow({ item }: { item: NetWorthItem }) {
  const isForeign = item.currency !== BASE_CURRENCY;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-hairline/60 py-2 text-sm last:border-b-0">
      <span className={item.is_asset ? 'text-ink' : 'text-status-critical'}>
        {item.label}
        {item.is_asset && item.is_liquid !== undefined ? (
          <span className="ml-2 text-xs font-normal text-ink-muted">{liquidityLabel(item.is_liquid)}</span>
        ) : null}
      </span>
      <span className={cn('text-right font-medium tabular-nums', item.is_asset ? 'text-ink' : 'text-status-critical')}>
        {item.is_asset ? '' : '–'}
        {formatCents(Math.abs(item.amount_cents), item.currency)}
        {isForeign && item.amount_base_cents != null ? (
          <span className="block text-xs font-normal text-ink-muted">
            ≈ {formatCents(Math.abs(item.amount_base_cents), BASE_CURRENCY)}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function liquidityLabel(isLiquid: boolean | null): string {
  if (isLiquid === true) return 'Líquido';
  if (isLiquid === false) return 'No líquido';
  return 'Sin clasificar';
}

function liquidityNotice(snapshot: NetWorthSnapshot): string {
  if (snapshot.liquidity_flags_available === false) {
    return 'Los activos líquidos todavía no se pueden calcular: falta aplicar la migración de liquidez en la base de datos.';
  }
  return 'Todavía no has marcado cuáles de tus activos son líquidos. Guarda un corte nuevo y marca «Líquido» en el dinero que podrías usar en una emergencia.';
}

function formatMonthName(value: string): string {
  return new Intl.DateTimeFormat('es-MX', { month: 'long' }).format(parseDateValue(value));
}

const SHORT_DAY_FORMAT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });

/** Rosen gradient area chart with X-axis date labels for net-worth snapshots. */
function NetWorthSparkline({ snapshots }: { snapshots: NetWorthSnapshot[] }) {
  const series = useMemo<AreaChartDatum[]>(() => {
    const ordered = [...snapshots]
      .filter((snapshot) => Number.isFinite(snapshot.net_worth_cents))
      .sort((a, b) => parseDateValue(a.snapshot_date).getTime() - parseDateValue(b.snapshot_date).getTime());
    if (ordered.length < 2) return [];
    return ordered.map((snapshot) => {
      const parsed = parseDateValue(snapshot.snapshot_date);
      const label = Number.isNaN(parsed.getTime()) ? snapshot.snapshot_date : SHORT_DAY_FORMAT.format(parsed);
      return {
        label,
        value: snapshot.net_worth_cents,
        formattedValue: formatCents(snapshot.net_worth_cents, BASE_CURRENCY),
      };
    });
  }, [snapshots]);

  if (series.length < 2) {
    return (
      <div className="flex h-[140px] items-center justify-center rounded-lg border border-dashed border-hairline text-sm text-ink-muted">
        Se necesita más de un corte para ver la tendencia
      </div>
    );
  }

  return (
    <AreaChart
      data={series}
      ariaLabel={`Tendencia del patrimonio neto en los últimos ${series.length} cortes`}
      color="var(--color-beam)"
      heightClassName="h-[140px]"
    />
  );
}

interface DraftItem {
  key: string;
  is_asset: boolean;
  label: string;
  item_type: string;
  amount: string;
  currency: string;
  // Rate to the base currency; only used (and required) when `currency` is not the base.
  fx: string;
  // Assets only. Starts from the item type (cash-like = liquid) until the user
  // toggles it, and is always sent for an asset: what the checkbox shows is
  // what is saved.
  is_liquid: boolean;
  liquid_touched: boolean;
}

function newDraftItem(isAsset: boolean): DraftItem {
  return {
    key: crypto.randomUUID(),
    is_asset: isAsset,
    label: '',
    item_type: 'other',
    amount: '',
    currency: BASE_CURRENCY,
    fx: '',
    is_liquid: false,
    liquid_touched: false,
  };
}

function NetWorthForm({
  onSaved,
  firstConceptRef,
}: {
  onSaved: () => void;
  firstConceptRef: RefObject<HTMLInputElement | null>;
}) {
  const putNetWorthMutation = usePutNetWorthSnapshotMutation();
  const f = useFieldErrors();
  const [snapshotDate, setSnapshotDate] = useState(() => formatDateOnly());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftItem[]>([newDraftItem(true)]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const removeItem = (key: string) => {
    setItems((current) => current.filter((item) => item.key !== key));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid: FieldErrors = {};
    if (!snapshotDate) invalid.date = 'Elige la fecha del corte.';
    const filledItems = items.filter((item) => item.label.trim() || item.amount);
    if (filledItems.length === 0) {
      invalid[`${items[0].key}:label`] = 'Escribe el concepto, por ejemplo «Cuenta de ahorro».';
      invalid[`${items[0].key}:amount`] = 'Escribe el monto.';
    }
    for (const item of filledItems) {
      if (!item.label.trim()) invalid[`${item.key}:label`] = 'Escribe el concepto.';
      if (!item.amount || !(Number(item.amount) >= 0)) invalid[`${item.key}:amount`] = 'Escribe el monto en números.';
      if (item.currency !== BASE_CURRENCY && !(Number(item.fx) > 0)) {
        invalid[`${item.key}:fx`] = `Escribe el tipo de cambio a ${BASE_CURRENCY}; debe ser mayor que cero.`;
      }
    }
    if (Object.keys(invalid).length > 0) {
      setStatus(
        Object.keys(invalid).some((name) => name.endsWith(':fx'))
          ? `Escribe el tipo de cambio a ${BASE_CURRENCY} de cada concepto en otra moneda.`
          : null,
      );
      f.fail(invalid);
      return;
    }
    f.reset();
    const validItems: NetWorthItem[] = filledItems.map((item) => ({
      is_asset: item.is_asset,
      label: item.label.trim(),
      item_type: item.item_type.trim() || 'other',
      amount_cents: Math.round(Number(item.amount) * 100),
      currency: item.currency,
      ...(item.currency !== BASE_CURRENCY ? { fx_rate_to_base: Number(item.fx) } : {}),
      ...(item.is_asset ? { is_liquid: item.is_liquid } : {}),
    }));
    setSaving(true);
    setStatus(null);
    try {
      await putNetWorthMutation.mutateAsync({ snapshot_date: snapshotDate, notes: notes || undefined, items: validItems });
      setStatus('Corte guardado.');
      setItems([newDraftItem(true)]);
      setNotes('');
      onSaved();
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar el corte.', { snapshot_date: 'date' });
      setStatus(parsed.message || null);
      f.fail(parsed.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-xs text-ink-muted">
          Fecha del corte
          <input
            type="date"
            value={snapshotDate}
            onChange={(event) => setSnapshotDate(event.target.value)}
            required
            {...f.attrs('date')}
            className="mt-1 h-9 rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
          />
          {f.message('date')}
        </label>
        <label className="block flex-1 min-w-[12rem] text-xs text-ink-muted">
          Notas (opcional)
          <input
            type="text"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none transition focus:border-cobalt/40 aria-invalid:border-status-critical"
          />
        </label>
      </div>

      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={item.key} className="space-y-2 rounded-lg border border-hairline p-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_1fr_auto_auto_auto_auto] xl:grid-cols-3">
              <select
                value={item.is_asset ? 'asset' : 'liability'}
                onChange={(event) => updateItem(item.key, { is_asset: event.target.value === 'asset' })}
                className="h-9 rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none focus:border-cobalt/40 aria-invalid:border-status-critical"
              >
                <option value="asset">Activo</option>
                <option value="liability">Pasivo</option>
              </select>
              <input
                ref={index === 0 ? firstConceptRef : undefined}
                type="text"
                aria-label="Concepto"
                placeholder="Concepto (ej. Cuenta de ahorro)"
                {...f.attrs(`${item.key}:label`)}
                value={item.label}
                onChange={(event) => updateItem(item.key, { label: event.target.value })}
                className="h-9 rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none focus:border-cobalt/40 xl:col-span-2"
              />
              <input
                type="text"
                placeholder="Categoría"
                value={item.item_type}
                onChange={(event) =>
                  updateItem(item.key, {
                    item_type: event.target.value,
                    ...(item.liquid_touched ? {} : { is_liquid: defaultIsLiquid(event.target.value) }),
                  })
                }
                className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none focus:border-cobalt/40 sm:w-28 xl:w-full"
              />
              <input
                type="number"
                step="0.01"
                aria-label="Monto"
                placeholder="Monto"
                {...f.attrs(`${item.key}:amount`)}
                value={item.amount}
                onChange={(event) => updateItem(item.key, { amount: event.target.value })}
                className="h-9 w-full rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none focus:border-cobalt/40 sm:w-28 xl:w-full"
              />
              <div className="flex items-center gap-2">
                <select
                  aria-label="Moneda"
                  value={item.currency}
                  onChange={(event) => updateItem(item.key, { currency: event.target.value })}
                  className="h-9 flex-1 rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink outline-none focus:border-cobalt/40 aria-invalid:border-status-critical"
                >
                  {SELECTABLE_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                <IconButton
                  onClick={() => removeItem(item.key)}
                  disabled={items.length <= 1}
                  className="h-9 w-auto rounded-lg border border-hairline bg-transparent px-2 text-ink-muted hover:border-hairline hover:bg-surface-2 hover:text-ink disabled:opacity-40"
                  aria-label="Quitar concepto"
                  tooltip="Quitar concepto de la lista"
                  side="top"
                  icon={<IconTrash aria-hidden="true" size={16} stroke={1.75} />}
                />
              </div>
            </div>
            {[`${item.key}:label`, `${item.key}:amount`, `${item.key}:fx`].map((name) => (
              <Fragment key={name}>{f.message(name)}</Fragment>
            ))}
            {item.is_asset ? (
              <label className="flex items-start gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  checked={item.is_liquid}
                  onChange={(event) => updateItem(item.key, { is_liquid: event.target.checked, liquid_touched: true })}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  <span className="font-medium text-ink-secondary">Líquido</span> · dinero que podrías usar en una
                  emergencia
                </span>
              </label>
            ) : null}
            {item.currency !== BASE_CURRENCY ? (
              <label className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                Tipo de cambio a {BASE_CURRENCY} (1 {item.currency} = ? {BASE_CURRENCY})
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  {...f.attrs(`${item.key}:fx`)}
                  value={item.fx}
                  onChange={(event) => updateItem(item.key, { fx: event.target.value })}
                  className="h-9 w-32 rounded-lg border border-hairline bg-canvas px-2 text-right text-sm text-ink outline-none focus:border-cobalt/40 aria-invalid:border-status-critical"
                />
              </label>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <WarmTooltip
          content="Agregar una fila de activo al corte"
          side="top"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <button
            type="button"
            onClick={() => setItems((current) => [...current, newDraftItem(true)])}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 text-sm text-ink-secondary transition hover:bg-surface-2"
          >
            <IconPlus aria-hidden="true" size={16} stroke={1.75} /> Agregar activo
          </button>
        </WarmTooltip>
        <WarmTooltip
          content="Agregar una fila de pasivo al corte"
          side="top"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <button
            type="button"
            onClick={() => setItems((current) => [...current, newDraftItem(false)])}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 text-sm text-ink-secondary transition hover:bg-surface-2"
          >
            <IconPlus aria-hidden="true" size={16} stroke={1.75} /> Agregar pasivo
          </button>
        </WarmTooltip>
        <button
          type="submit"
          disabled={saving}
          className="ml-auto inline-flex h-9 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? 'Guardando' : 'Guardar corte'}
        </button>
      </div>

      {status ? <p className="text-xs text-ink-muted">{status}</p> : null}
    </form>
  );
}
