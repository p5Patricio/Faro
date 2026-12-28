import { useId, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Panel } from '../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { useFieldErrors, type FieldErrors } from '../../lib/fieldErrors.tsx';
import { BODY, BUTTON, FIELD, HEAD, LABEL, formatDay, money, percent } from '../../lib/formStyles.ts';
import { BROKERS, type BrokerKey } from '../bot-lab/api.ts';
import { decimalToCents } from '../investments/api.ts';
import { compareDosing, type DosingInput, type DosingResult, type DosingScenario } from './api.ts';

const SCENARIOS: Record<DosingScenario, { label: string; amount: string; hint: string; now: string; wait: string }> = {
  lump: {
    label: 'Ya tengo el dinero',
    amount: 'Monto total (MXN)',
    hint: 'Compara invertir todo el primer día con repartirlo en partes iguales, una por mes.',
    now: 'Invertir todo el primer día',
    wait: 'Repartirlo cada mes',
  },
  income: {
    label: 'Invierto lo que gano cada mes',
    amount: 'Aportación mensual (MXN)',
    hint: 'Aquí no hay un monto esperando: aportar cada mes ya es invertir en cuanto tienes el dinero. Se compara con juntarlo y comprar todo con la última aportación.',
    now: 'Invertir cada mes',
    wait: 'Juntarlo y comprar al final',
  },
};

type Values = { ticker: string; amount: string; months: string; yield: string };
const count = new Intl.NumberFormat('es-MX');

function read(values: Values, scenario: DosingScenario, broker: BrokerKey): { input: DosingInput } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  const amount = decimalToCents(values.amount);
  const months = Number(values.months);
  if (!values.ticker.trim()) errors.ticker = 'Escribe un activo, por ejemplo SPY.';
  if (amount === null || amount < 10_000 || amount > 1e10) errors.amount = 'Escribe un monto entre 100 y cien millones, con dos decimales como máximo.';
  if (!/^\d+$/.test(values.months.trim()) || months < 2 || months > 36) errors.months = 'Escribe un número entero de 2 a 36.';
  if (!/^\d+(\.\d{1,4})?$/.test(values.yield.trim()) || Number(values.yield) > 30) errors.yield = 'Escribe un rendimiento entre 0 y 30.';
  if (amount === null || Object.keys(errors).length > 0) return { errors };
  return { input: { ticker: values.ticker.trim().toUpperCase(), scenario, amount_cents: amount, months, cash_yield_pct: values.yield.trim(), broker } };
}

function Result({ data }: { data: DosingResult }) {
  const names = SCENARIOS[data.scenario];
  const rows = [{ name: names.now, option: data.now }, { name: names.wait, option: data.wait }];
  const share = (wins: number) => `${Math.round((wins / data.starts) * 100)}%`;
  const leader = data.now.wins === data.wait.wins ? null : data.now.wins > data.wait.wins ? rows[0] : rows[1];
  const gap = data.difference_cents;
  return (
    <div className="mt-5 space-y-3 border-t border-hairline/50 pt-5 text-sm text-ink-secondary">
      <p className="text-xl font-semibold text-ink">
        {leader
          ? `«${leader.name}» ganó en ${count.format(leader.option.wins)} de ${count.format(data.starts)} fechas (${share(leader.option.wins)})`
          : 'Ninguna opción ganó más veces que la otra'}
      </p>
      <p>
        {gap === 0
          ? 'La diferencia típica es cero.'
          : `Diferencia típica: ${money(Math.abs(gap))} (${Math.abs(data.difference_pct).toFixed(2)}% de los ${money(data.contributed_cents)} aportados) a favor de «${gap > 0 ? names.now : names.wait}».`}
        {data.ties > 0 ? ` Hubo ${count.format(data.ties)} empates.` : ''}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Resultado de cada opción con {data.ticker}</caption>
          <thead className={HEAD}>
            <tr>
              <th scope="col">Opción</th><th scope="col">Veces que ganó</th><th scope="col">Ventaja típica al ganar</th>
              <th scope="col">Valor final típico</th><th scope="col">Peor caída</th>
            </tr>
          </thead>
          <tbody className={BODY}>
            {rows.map(({ name, option }) => (
              <tr key={name} className="tabular-nums">
                <th scope="row" className="py-2 pr-4 text-left font-medium text-ink">{name}</th>
                <td>{count.format(option.wins)} ({share(option.wins)})</td>
                <td>{option.margin_cents === null ? 'Nunca ganó' : money(option.margin_cents)}</td>
                <td>{money(option.final_cents)}</td>
                <td>{percent(option.worst_fall_pct)}, empezando el {formatDay(option.worst_fall_start)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Precios de {data.ticker} del {formatDay(data.from)} al {formatDay(data.to)}. Las fechas vecinas comparten casi los mismos
        precios: en ese tiempo solo {data.separate_periods === 1 ? 'cabe 1 periodo' : `caben ${data.separate_periods} periodos`} de{' '}
        {data.months} meses sin encimarse, así que el porcentaje es menos seguro de lo que parece.
      </p>
      <p className="text-xs text-ink-muted">
        Típico es el valor de en medio de todas las fechas. La peor caída es lo más abajo que estuvo tu dinero, contando el efectivo en
        espera, frente a lo que habías puesto. {data.note}
      </p>
    </div>
  );
}

/** Investing at once or month by month, over every stored start date. Nothing typed here is stored. */
export function DosingPanel() {
  const id = useId();
  const [scenario, setScenario] = useState<DosingScenario>('lump');
  const [broker, setBroker] = useState<BrokerKey>('gbm');
  const [values, setValues] = useState<Values>({ ticker: 'SPY', amount: '', months: '12', yield: '0' });
  const f = useFieldErrors();
  const dosing = useMutation({ mutationFn: compareDosing });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = read(values, scenario, broker);
    if ('errors' in parsed) return f.fail(parsed.errors);
    f.reset();
    dosing.mutate(parsed.input);
  };
  const fields: { key: keyof Values; label: string; mode?: 'decimal' | 'numeric' }[] = [
    { key: 'ticker', label: 'Activo' },
    { key: 'amount', label: SCENARIOS[scenario].amount, mode: 'decimal' },
    { key: 'months', label: 'Meses', mode: 'numeric' },
    { key: 'yield', label: 'Rendimiento anual del efectivo en espera (%)', mode: 'decimal' },
  ];
  return (
    <Panel title="¿Invertir de golpe o poco a poco?">
      <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor={`${id}-scenario`} className={LABEL}>Tu situación</label>
          <select id={`${id}-scenario`} aria-describedby={`${id}-hint`} value={scenario} onChange={(e) => setScenario(e.target.value as DosingScenario)} className={FIELD}>
            {Object.entries(SCENARIOS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          </select>
        </div>
        {fields.map(({ key, label, mode }) => (
          <div key={key}>
            <label htmlFor={`${id}-${key}`} className={LABEL}>{label}</label>
            <input
              id={`${id}-${key}`}
              inputMode={mode}
              value={values[key]}
              onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
              {...f.attrs(key)}
              className={FIELD}
            />
            {f.message(key)}
          </div>
        ))}
        <div>
          <label htmlFor={`${id}-broker`} className={LABEL}>Comisiones de</label>
          <select id={`${id}-broker`} value={broker} onChange={(e) => setBroker(e.target.value as BrokerKey)} className={FIELD}>
            {Object.entries(BROKERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className="flex flex-col items-start gap-3 sm:col-span-2 lg:col-span-3">
          <p id={`${id}-hint`} className="text-xs text-ink-muted">{SCENARIOS[scenario].hint}</p>
          <button type="submit" className={BUTTON} disabled={dosing.isPending}>{dosing.isPending ? 'Comparando…' : 'Comparar'}</button>
        </div>
      </form>
      {dosing.error ? (
        <p role="alert" className="mt-3 text-sm text-status-critical">{apiErrorDetail(dosing.error, 'No se pudo hacer la comparación.')}</p>
      ) : null}
      {dosing.data ? <Result data={dosing.data} /> : null}
    </Panel>
  );
}
