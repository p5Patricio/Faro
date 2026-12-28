import { useId, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AreaChart } from '../../components/charts/AreaChart.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { useFieldErrors, type FieldErrors } from '../../lib/fieldErrors.tsx';
import { BUTTON, FIELD, LABEL, money } from '../../lib/formStyles.ts';
import { decimalToCents, runCompound, type CompoundInput, type CompoundResult } from './api.ts';

const FIELDS = [
  { key: 'initial', label: 'Monto inicial (MXN)' },
  { key: 'monthly', label: 'Aportación mensual (MXN)' },
  { key: 'years', label: 'Años' },
  { key: 'return', label: 'Rendimiento anual (%)' },
  { key: 'fee', label: 'Comisión anual (%)' },
  { key: 'compare', label: 'Comparar con otra comisión (%)' },
  { key: 'inflation', label: 'Inflación anual (%)' },
] as const;
type Values = Record<(typeof FIELDS)[number]['key'], string>;

// 3% is Banxico's inflation target. The return starts empty on purpose: Faro does not suggest one.
const START: Values = { initial: '', monthly: '', years: '20', return: '', fee: '0.25', compare: '2.5', inflation: '3' };

const inRange = (text: string, low: number, high: number) =>
  /^-?\d+(\.\d{1,4})?$/.test(text.trim()) && Number(text) >= low && Number(text) <= high;

function read(values: Values): { input: CompoundInput } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  const initial = decimalToCents(values.initial || '0');
  const monthly = decimalToCents(values.monthly || '0');
  if (initial === null || initial > 1e11) errors.initial = 'Escribe un monto de hasta mil millones, con dos decimales como máximo.';
  if (monthly === null || monthly > 1e10) errors.monthly = 'Escribe un monto de hasta cien millones, con dos decimales como máximo.';
  if (initial === 0 && monthly === 0) errors.initial = 'Escribe un monto inicial o una aportación mensual.';
  if (!/^\d+$/.test(values.years.trim()) || !inRange(values.years, 1, 60)) errors.years = 'Escribe un número entero de 1 a 60.';
  if (!inRange(values.return, -50, 30)) errors.return = 'Escribe un rendimiento entre -50 y 30.';
  if (!inRange(values.fee, 0, 10)) errors.fee = 'Escribe una comisión entre 0 y 10.';
  if (values.compare.trim() && !inRange(values.compare, 0, 10)) errors.compare = 'Escribe una comisión entre 0 y 10, o deja vacío.';
  if (!inRange(values.inflation, 0, 30)) errors.inflation = 'Escribe una inflación entre 0 y 30.';
  if (initial === null || monthly === null || Object.keys(errors).length > 0) return { errors };
  return {
    input: {
      initial_cents: initial, monthly_cents: monthly, years: Number(values.years), return_pct: values.return.trim(),
      fee_pct: values.fee.trim(), inflation_pct: values.inflation.trim(), compare_fee_pct: values.compare.trim() || null,
    },
  };
}

const span = (years: number) => (years === 1 ? '1 año' : `${years} años`);

function Result({ input, data }: { input: CompoundInput; data: CompoundResult }) {
  const { result, compared } = data;
  const gap = compared ? result.value_cents - compared.value_cents : 0;
  return (
    <div className="mt-5 grid gap-5 border-t border-hairline/50 pt-5 lg:grid-cols-2">
      <div className="space-y-3 text-sm text-ink-secondary">
        <p className="text-xl font-semibold text-ink">Tendrías {money(result.value_cents)} en {span(input.years)}</p>
        <p>
          Con {input.return_pct}% anual, {input.fee_pct}% de comisión y {input.inflation_pct}% de inflación, equivale a lo que hoy
          compran {money(result.real_value_cents)}.
        </p>
        <p>
          Habrías aportado {money(result.contributed_cents)}, que en pesos de hoy son {money(result.real_contributed_cents)}.
          {result.real_value_cents < result.real_contributed_cents ? ' Perderías poder de compra.' : ''}
        </p>
        <p>La comisión de {input.fee_pct}% te costaría {money(result.fee_cost_cents)}.</p>
        {compared ? (
          <p>
            Con {input.compare_fee_pct}% anual terminarías con {money(compared.value_cents)}
            {gap === 0 ? ', lo mismo.' : `: ${money(Math.abs(gap))} ${gap > 0 ? 'menos' : 'más'}.`}
          </p>
        ) : null}
      </div>
      <div>
        <h3 className="text-xs font-medium text-ink-muted">Valor en pesos de hoy, año por año</h3>
        <AreaChart
          ariaLabel={`Valor en pesos de hoy: de ${money(result.timeline[0].real_value_cents)} a ${money(result.real_value_cents)} en ${span(input.years)}`}
          color="var(--color-cobalt)"
          className="mt-2"
          data={result.timeline.map((row) => ({
            label: row.year === 0 ? 'Hoy' : `Año ${row.year}`, value: row.real_value_cents, formattedValue: money(row.real_value_cents),
          }))}
        />
      </div>
      <p className="text-xs text-ink-muted lg:col-span-2">{data.note}</p>
    </div>
  );
}

/** Compound growth with monthly contributions, a fee and inflation: nothing typed here is stored. */
export function CompoundPanel() {
  const id = useId();
  const [values, setValues] = useState(START);
  const f = useFieldErrors();
  const compound = useMutation({ mutationFn: runCompound });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = read(values);
    if ('errors' in parsed) return f.fail(parsed.errors);
    f.reset();
    compound.mutate(parsed.input);
  };
  return (
    <Panel title="Calculadora de interés compuesto">
      <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map(({ key, label }) => (
          <div key={key}>
            <label htmlFor={`${id}-${key}`} className={LABEL}>{label}</label>
            <input
              id={`${id}-${key}`}
              inputMode={key === 'years' ? 'numeric' : 'decimal'}
              value={values[key]}
              onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
              {...f.attrs(key)}
              className={FIELD}
            />
            {f.message(key)}
          </div>
        ))}
        <button type="submit" className={`${BUTTON} mt-[1.375rem] self-start`} disabled={compound.isPending}>Calcular</button>
      </form>
      {compound.error ? (
        <p role="alert" className="mt-3 text-sm text-status-critical">{apiErrorDetail(compound.error, 'No se pudo hacer el cálculo.')}</p>
      ) : null}
      {compound.data && compound.variables ? <Result input={compound.variables} data={compound.data} /> : null}
    </Panel>
  );
}
