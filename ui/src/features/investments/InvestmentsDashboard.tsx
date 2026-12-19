import { cloneElement, useId, useRef, useState, type FormEvent, type ReactElement, type ReactNode, type RefObject } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconBriefcase, IconDownload, IconInfoCircle } from '@tabler/icons-react';
import WarmTooltip from '../../components/reactbits/WarmTooltip.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { MissingValue } from '../../components/ui/MissingData.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { InfoLabel } from '../../components/ui/Tooltip.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { parseApiError, useFieldErrors, type FieldErrors } from '../../lib/fieldErrors.tsx';
import { queryKeys } from '../../lib/queryKeys.ts';
import { formatCents, formatDateOnly, formatShortDate, parseDateValue, BASE_CURRENCY } from '../finance/lib/format.ts';
import { ConstanciasPanel } from './ConstanciasPanel.tsx';
import {
  CONCEPT_LABELS,
  INSTRUMENT_LABELS,
  INVESTMENTS_URL,
  KIND_LABELS,
  decimalToCents,
  fetchInvestments,
  formatQuantity,
  putAccount,
  putOperation,
  type InstrumentType,
  type InvestmentAccount,
  type InvestmentOperation,
  type OperationKind,
  type Position,
  type Worksheet,
} from './api.ts';

const FIELD_CLASS =
  'mt-1.5 h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink outline-none transition focus:border-cobalt/50 aria-invalid:border-status-critical';
const LABEL_CLASS = 'block text-xs font-medium text-ink-muted';
const BUTTON_CLASS =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-cobalt/30 bg-cobalt/10 px-4 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50';
const ACTION_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/50';
const QUANTITY_KINDS: OperationKind[] = ['buy', 'sell', 'split'];
const STALE_OPERATIONS_DAYS = 45;
const MS_PER_DAY = 86_400_000;

function getLatestOperationDate(operations: InvestmentOperation[]): Date | null {
  let latest: Date | null = null;
  for (const operation of operations) {
    const parsed = parseDateValue(operation.trade_date);
    if (Number.isNaN(parsed.getTime())) continue;
    if (!latest || parsed.getTime() > latest.getTime()) {
      latest = parsed;
    }
  }
  return latest;
}

function daysSinceDate(date: Date, reference: Date): number {
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const startOfRef = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate()).getTime();
  return Math.round((startOfRef - startOfDate) / MS_PER_DAY);
}

function formatLongEsMxDate(date: Date): string {
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

interface LedgerData {
  accounts: InvestmentAccount[];
  positions: Position[];
  operations: InvestmentOperation[];
  worksheet: Worksheet;
  disclaimer: string;
}

export function InvestmentsDashboard({ now }: { now?: Date } = {}) {
  const operationSymbolRef = useRef<HTMLInputElement>(null);
  const accountNameRef = useRef<HTMLInputElement>(null);
  const [year, setYear] = useState(() => (now ?? new Date()).getFullYear());
  const ledgerQuery = useQuery<LedgerData>({
    queryKey: queryKeys.investments.ledger(year),
    queryFn: ({ signal }) => fetchInvestments(year, signal),
  });

  const focusOperationForm = () => {
    operationSymbolRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    operationSymbolRef.current?.focus();
  };
  const focusAccountForm = () => {
    accountNameRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    accountNameRef.current?.focus();
  };

  const data = ledgerQuery.data ?? null;
  const error = ledgerQuery.error
    ? apiErrorDetail(ledgerQuery.error, 'No se pudo cargar el libro de inversiones.')
    : null;

  if (error) {
    return (
      <EmptyState
        variant="error"
        title="Inversiones no disponibles"
        hint={error}
        onRetry={() => void ledgerQuery.refetch()}
      />
    );
  }
  if (!data) return <SkeletonLines rows={6} />;

  const latestOperationDate = getLatestOperationDate(data.operations);
  const isStaleOperations =
    latestOperationDate !== null && daysSinceDate(latestOperationDate, now ?? new Date()) > STALE_OPERATIONS_DAYS;
  const hasAccounts = data.accounts.length > 0;
  const primaryAction = (
    <button
      type="button"
      onClick={hasAccounts ? focusOperationForm : focusAccountForm}
      className={ACTION_BUTTON_CLASS}
    >
      {hasAccounts ? '+ Registrar operación' : '+ Crear cuenta'}
    </button>
  );

  return (
    <div className="space-y-4">
      {isStaleOperations && latestOperationDate ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline/70 bg-surface-2/70 px-3.5 py-2.5 text-sm text-ink-secondary"
        >
          <p className="flex items-start gap-2">
            <IconInfoCircle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0 text-ink-muted" />
            <span>
              Tu última operación registrada es del {formatLongEsMxDate(latestOperationDate)}. Si hiciste movimientos después, regístralos para que tus posiciones estén al día.
            </span>
          </p>
          {primaryAction}
        </div>
      ) : null}
      <p className="flex w-full items-start gap-2 rounded-lg border border-hairline/70 bg-surface px-3 py-2 text-xs text-ink-muted">
        <IconInfoCircle aria-hidden="true" size={14} stroke={1.75} className="mt-0.5 shrink-0" />
        <span className="max-w-[90ch]">{data.disclaimer}</span>
      </p>
      <PositionsPanel positions={data.positions} primaryAction={primaryAction} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4">
          <ConstanciasPanel year={year} />
          <OperationsPanel operations={data.operations} accounts={data.accounts} primaryAction={primaryAction} />
        </div>
        <div className="space-y-4">
          <Panel title="Registrar operación" icon={<IconBriefcase aria-hidden="true" size={16} stroke={1.75} />}>
            {hasAccounts ? (
              <OperationForm accounts={data.accounts} symbolRef={operationSymbolRef} />
            ) : (
              <EmptyState
                icon={<IconBriefcase aria-hidden="true" size={24} stroke={1.75} />}
                title="Primero crea una cuenta"
                hint="Agrega tu casa de bolsa, exchange o banco para poder registrar operaciones."
                action={primaryAction}
              />
            )}
            <AccountForm nameRef={accountNameRef} />
          </Panel>
          <WorksheetPanel
            worksheet={data.worksheet}
            accounts={data.accounts}
            year={year}
            onYearChange={setYear}
            primaryAction={primaryAction}
          />
        </div>
      </div>
    </div>
  );
}

const REPORTO_HINT =
  'Reporto: operación de muy corto plazo respaldada por valores (como Smart Cash) que genera intereses diarios.';

function SymbolLabel({ symbol }: { symbol: string }) {
  if (/reporto/i.test(symbol)) {
    return <InfoLabel label={symbol} hint={REPORTO_HINT} />;
  }
  return <>{symbol}</>;
}

function PositionsPanel({ positions, primaryAction }: { positions: Position[]; primaryAction: ReactNode }) {
  return (
    <Panel title="Posiciones">
      {positions.length === 0 ? (
        <EmptyState
          icon={<IconBriefcase aria-hidden="true" size={24} stroke={1.75} />}
          title="Aún no hay posiciones"
          hint="Registra tu primera compra para ver tus posiciones y su costo promedio en pesos."
          action={primaryAction}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Posiciones con costo promedio en pesos</caption>
            <thead className="text-left text-xs text-ink-muted">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Emisora</th>
                <th scope="col" className="py-2 pr-3 font-medium">Cuenta</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Títulos</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  <InfoLabel
                    label="Costo promedio"
                    hint="Precio promedio pagado por cada título en esta cuenta, sumando comisiones e IVA en pesos."
                  />
                </th>
                <th scope="col" className="py-2 text-right font-medium">Costo total</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((position) => (
                <tr key={`${position.account_id}-${position.symbol}`} className="border-t border-hairline/50">
                  <td className="py-2 pr-3">
                    <span className="font-medium text-ink"><SymbolLabel symbol={position.symbol} /></span>
                    <span className="block text-xs text-ink-muted">{INSTRUMENT_LABELS[position.instrument_type]}</span>
                  </td>
                  <td className="py-2 pr-3 text-ink-secondary">{position.account_name ?? <MissingValue />}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatQuantity(position.quantity)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {position.average_cost_mxn_cents === null
                      ? <MissingValue />
                      : formatCents(Math.round(Number(position.average_cost_mxn_cents)))}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatCents(position.cost_basis_mxn_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function AccountForm({ nameRef }: { nameRef: RefObject<HTMLInputElement | null> }) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const accountMutation = useMutation({
    mutationFn: putAccount,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.investments.all });
    },
  });
  const [name, setName] = useState('');
  const [broker, setBroker] = useState('');
  const [error, setError] = useState<string | null>(null);
  const f = useFieldErrors();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(null);
      f.fail({ name: 'Ponle un nombre a la cuenta, por ejemplo «GBM SIC».' });
      return;
    }
    f.reset();
    setError(null);
    try {
      await accountMutation.mutateAsync({ name: name.trim(), broker: broker.trim() || undefined });
      setName('');
      setBroker('');
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar la cuenta.', { name: 'name', broker: 'broker' });
      setError(parsed.message || null);
      f.fail(parsed.fields);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 grid gap-3 border-t border-hairline/50 pt-4 sm:grid-cols-[1fr_1fr_auto]">
      <div>
        <label htmlFor={`${idPrefix}-name`} className={LABEL_CLASS}>Nueva cuenta</label>
        <input ref={nameRef} id={`${idPrefix}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="GBM SIC" {...f.attrs('name')} className={FIELD_CLASS} />
        {f.message('name')}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-broker`} className={LABEL_CLASS}>Intermediario</label>
        <input id={`${idPrefix}-broker`} value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="GBM" {...f.attrs('broker')} className={FIELD_CLASS} />
        {f.message('broker')}
      </div>
      <button type="submit" className={`${BUTTON_CLASS} self-end`}>Crear cuenta</button>
      {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-3">{error}</p> : null}
    </form>
  );
}

const OPERATION_API_FIELDS = {
  account_id: 'account',
  symbol: 'symbol',
  trade_date: 'date',
  quantity: 'quantity',
  amount_cents: 'amount',
  fee_cents: 'fee',
  tax_withheld_cents: 'withheld',
  fx_rate_to_mxn: 'fx',
  fx_rate_date: 'fx-date',
};

function OperationForm({
  accounts,
  symbolRef,
}: {
  accounts: InvestmentAccount[];
  symbolRef: RefObject<HTMLInputElement | null>;
}) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const operationMutation = useMutation({
    mutationFn: putOperation,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.investments.all });
    },
  });
  const [accountId, setAccountId] = useState(accounts[0].id);
  const [kind, setKind] = useState<OperationKind>('buy');
  const [instrumentType, setInstrumentType] = useState<InstrumentType>('accion_sic');
  const [symbol, setSymbol] = useState('');
  const [tradeDate, setTradeDate] = useState(() => formatDateOnly());
  const [quantity, setQuantity] = useState('');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [withheld, setWithheld] = useState('');
  const [currency, setCurrency] = useState(BASE_CURRENCY);
  const [fxRate, setFxRate] = useState('');
  const [fxDate, setFxDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const f = useFieldErrors();
  const isForeign = currency !== BASE_CURRENCY;
  const needsQuantity = QUANTITY_KINDS.includes(kind);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amountCents = kind === 'split' ? 0 : decimalToCents(amount || '0');
    const feeCents = decimalToCents(fee || '0');
    const withheldCents = decimalToCents(withheld || '0');
    const invalid: FieldErrors = {};
    if (!symbol.trim()) invalid.symbol = 'Escribe la emisora o el símbolo, por ejemplo FUNO11.';
    if (!tradeDate) invalid.date = 'Elige la fecha de la operación.';
    if (amountCents === null) invalid.amount = 'Escribe el monto con hasta dos decimales.';
    if (feeCents === null) invalid.fee = 'Escribe la comisión con hasta dos decimales.';
    if (withheldCents === null) invalid.withheld = 'Escribe la retención con hasta dos decimales.';
    if (needsQuantity && !/^\d+(\.\d+)?$/.test(quantity.trim())) {
      invalid.quantity = kind === 'split' ? 'Indica el factor del split (2 = dos por uno).' : 'Indica la cantidad de títulos.';
    }
    if (isForeign && !/^\d+(\.\d+)?$/.test(fxRate.trim())) {
      invalid.fx = `Escribe el tipo de cambio ${currency}→${BASE_CURRENCY}.`;
    }
    if (isForeign && !fxDate) invalid['fx-date'] = 'Elige la fecha del tipo de cambio.';
    if (Object.keys(invalid).length > 0 || amountCents === null || feeCents === null || withheldCents === null) {
      setError(null);
      f.fail(invalid);
      return;
    }
    f.reset();
    setSaving(true);
    setError(null);
    try {
      await operationMutation.mutateAsync({
        client_id: crypto.randomUUID(),
        account_id: accountId,
        trade_date: tradeDate,
        kind,
        symbol: symbol.trim(),
        instrument_type: instrumentType,
        quantity: needsQuantity ? quantity.trim() : null,
        amount_cents: amountCents,
        fee_cents: feeCents,
        tax_withheld_cents: withheldCents,
        currency,
        fx_rate_to_mxn: isForeign ? fxRate.trim() : null,
        fx_rate_date: isForeign ? fxDate : null,
        fx_source: isForeign ? 'manual' : null,
      });
      setSymbol('');
      setQuantity('');
      setAmount('');
      setFee('');
      setWithheld('');
    } catch (caught) {
      const parsed = parseApiError(caught, 'No se pudo guardar la operación.', OPERATION_API_FIELDS);
      setError(parsed.message || null);
      f.fail(parsed.fields);
    } finally {
      setSaving(false);
    }
  };

  const field = (key: string, label: string, input: ReactElement<object>, hint?: string, labelHint?: string) => (
    <div>
      <div className="flex items-center gap-1">
        <label htmlFor={`${idPrefix}-${key}`} className={LABEL_CLASS}>{label}</label>
        {labelHint ? <InfoLabel label="" hint={labelHint} /> : null}
      </div>
      {cloneElement(input, f.attrs(key))}
      {f.message(key)}
      {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2">
      {field('account', 'Cuenta', (
        <select id={`${idPrefix}-account`} value={accountId} onChange={(e) => setAccountId(e.target.value)} className={FIELD_CLASS}>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      ))}
      {field('kind', 'Operación', (
        <select id={`${idPrefix}-kind`} value={kind} onChange={(e) => setKind(e.target.value as OperationKind)} className={FIELD_CLASS}>
          {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      ))}
      {field('symbol', 'Emisora o símbolo', (
        <input ref={symbolRef} id={`${idPrefix}-symbol`} value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="FUNO11, VOO, BTC" className={FIELD_CLASS} />
      ))}
      {field('instrument', 'Tipo de instrumento', (
        <select id={`${idPrefix}-instrument`} value={instrumentType} onChange={(e) => setInstrumentType(e.target.value as InstrumentType)} className={FIELD_CLASS}>
          {Object.entries(INSTRUMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      ))}
      {field('date', 'Fecha de la operación', (
        <input id={`${idPrefix}-date`} type="date" value={tradeDate} onChange={(e) => setTradeDate(e.target.value)} className={FIELD_CLASS} />
      ))}
      {needsQuantity
        ? field('quantity', kind === 'split' ? 'Factor del split' : 'Títulos', (
            <input id={`${idPrefix}-quantity`} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={`${FIELD_CLASS} text-right`} />
          ))
        : null}
      {kind !== 'split'
        ? field(
            'amount',
            kind === 'fee' ? 'Monto (usa el campo comisión)' : 'Monto bruto',
            <input id={`${idPrefix}-amount`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${FIELD_CLASS} text-right`} />,
            kind === 'buy'
              ? 'Títulos × precio, sin comisión.'
              : kind === 'sell'
                ? 'Títulos × precio, sin comisión (venta o enajenación).'
                : kind === 'interest'
                  ? 'Interés pagado (por ejemplo, de reporto o cuenta de efectivo).'
                  : undefined,
          )
        : null}
      {field('fee', 'Comisión (con IVA)', (
        <input id={`${idPrefix}-fee`} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} className={`${FIELD_CLASS} text-right`} />
      ))}
      {field(
        'withheld',
        'Retención',
        <input id={`${idPrefix}-withheld`} inputMode="decimal" value={withheld} onChange={(e) => setWithheld(e.target.value)} className={`${FIELD_CLASS} text-right`} />,
        'ISR retenido o impuesto extranjero que descontó tu intermediario, según tu constancia.',
        'Impuesto descontado directamente por tu banco o casa de bolsa antes de entregarte el pago.',
      )}
      {field('currency', 'Moneda', (
        <select id={`${idPrefix}-currency`} value={currency} onChange={(e) => setCurrency(e.target.value)} className={FIELD_CLASS}>
          {[BASE_CURRENCY, 'USD', 'CAD', 'EUR'].map((code) => <option key={code} value={code}>{code}</option>)}
        </select>
      ))}
      {isForeign ? (
        <>
          {field('fx', `Tipo de cambio ${currency}→${BASE_CURRENCY}`, (
            <input id={`${idPrefix}-fx`} inputMode="decimal" value={fxRate} onChange={(e) => setFxRate(e.target.value)} className={`${FIELD_CLASS} text-right`} />
          ))}
          {field('fx-date', 'Fecha del tipo de cambio', (
            <input id={`${idPrefix}-fx-date`} type="date" value={fxDate} onChange={(e) => setFxDate(e.target.value)} className={FIELD_CLASS} />
          ), 'Por ejemplo, el FIX publicado en el DOF el día anterior.')}
        </>
      ) : null}
      {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-2">{error}</p> : null}
      <button type="submit" disabled={saving} className={`${BUTTON_CLASS} sm:col-span-2`}>
        {saving ? 'Guardando' : 'Guardar operación'}
      </button>
    </form>
  );
}

function WorksheetPanel({
  worksheet,
  accounts,
  year,
  onYearChange,
  primaryAction,
}: {
  worksheet: Worksheet;
  accounts: InvestmentAccount[];
  year: number;
  onYearChange: (year: number) => void;
  primaryAction: ReactNode;
}) {
  const idPrefix = useId();
  const names = new Map(accounts.map((account) => [account.id, account.name]));
  const currentYear = new Date().getFullYear();
  return (
    <Panel
      title="Papeles de trabajo para tu contador"
      actions={
        <WarmTooltip
          content={`Descargar hoja de trabajo ${year} en CSV`}
          side="bottom"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <a href={`${INVESTMENTS_URL}/worksheet?year=${year}&format=csv`} className={BUTTON_CLASS} download>
            <IconDownload aria-hidden="true" size={16} stroke={1.75} />
            CSV {year}
          </a>
        </WarmTooltip>
      }
    >
      <label htmlFor={`${idPrefix}-year`} className={LABEL_CLASS}>Año</label>
      <select id={`${idPrefix}-year`} value={year} onChange={(e) => onYearChange(Number(e.target.value))} className={`${FIELD_CLASS} w-32`}>
        {[currentYear, currentYear - 1, currentYear - 2].map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      {worksheet.summary.length === 0 ? (
        <EmptyState
          className="mt-3"
          icon={<IconInfoCircle aria-hidden="true" size={24} stroke={1.75} />}
          title={`Sin ventas, dividendos ni intereses registrados en ${year}`}
          hint="Cuando registres movimientos del año, aquí verás el resumen informativo para tu contador."
          action={primaryAction}
        />
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {worksheet.summary.map((row) => (
            <li key={`${row.account_id}-${row.concept}`} className="flex justify-between gap-3 border-t border-hairline/50 pt-2">
              <span>
                <span className="text-ink">
                  {row.concept === 'sale_gain' ? (
                    <InfoLabel
                      label="Ganancia o pérdida en ventas"
                      hint="Resultado informativo por venta (enajenación) de títulos calculado con costo promedio por cuenta."
                    />
                  ) : (
                    CONCEPT_LABELS[row.concept] ?? row.concept
                  )}
                </span>
                <span className="block text-xs text-ink-muted">{names.get(row.account_id) ?? row.account_id}</span>
              </span>
              <span className="text-right tabular-nums">
                {formatCents(row.amount_mxn_cents)}
                {row.tax_withheld_mxn_cents ? (
                  <span className="block text-xs text-ink-muted">Retenido {formatCents(row.tax_withheld_mxn_cents)}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function OperationsPanel({
  operations,
  accounts,
  primaryAction,
}: {
  operations: InvestmentOperation[];
  accounts: InvestmentAccount[];
  primaryAction: ReactNode;
}) {
  const names = new Map(accounts.map((account) => [account.id, account.name]));
  const shown = operations.slice(0, 50);
  return (
    <Panel title="Operaciones recientes">
      {shown.length === 0 ? (
        <EmptyState
          icon={<IconBriefcase aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin operaciones registradas"
          hint="Registra compras, ventas, dividendos o intereses para llevar tu libro al día."
          action={primaryAction}
        />
      ) : (
        <ul className="space-y-2 text-sm">
          {shown.map((operation) => (
            <li key={operation.client_id} className="flex justify-between gap-3 border-t border-hairline/50 pt-2">
              <span>
                <span className="text-ink">
                  {KIND_LABELS[operation.kind]} · <SymbolLabel symbol={operation.symbol} />
                </span>
                <span className="block text-xs text-ink-muted">
                  {formatShortDate(operation.trade_date)} · {names.get(operation.account_id) ?? <MissingValue />}
                  {operation.quantity ? ` · ${formatQuantity(operation.quantity)} ${formatQuantity(operation.quantity) === '1' ? 'título' : 'títulos'}` : ''}
                </span>
              </span>
              <span className="text-right tabular-nums">
                {formatCents(operation.amount_cents, operation.currency)}
                {operation.currency !== BASE_CURRENCY && operation.fx_rate_to_mxn ? (
                  <span className="block text-xs text-ink-muted">TC {operation.fx_rate_to_mxn}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {operations.length > shown.length ? (
        <p className="mt-2 text-xs text-ink-muted">Se muestran las 50 más recientes de {operations.length}.</p>
      ) : null}
    </Panel>
  );
}
