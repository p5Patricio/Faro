import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BUTTON, FIELD, LABEL } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { INSTRUMENT_LABELS, decimalToCents, putPlan, type InvestmentPlan, type InstrumentType, type PlanResponse, type PlanTarget, type Sleeve } from './api.ts';

const EMPTY: PlanTarget = { symbol: '', instrument_type: 'etf', sleeve: 'indizada', target_pct: '' };
/** "12.50" -> 1250, so the sum is exact. */
const hundredths = (text: string) => decimalToCents(text) ?? Number.NaN;
const trimmed = (text: string) => String(Number(text));

/** The mix, the monthly amount and the user's own limits. Nothing is suggested. */
export function PlanForm({ plan, brokers, onDone, onCancel }: {
  plan: InvestmentPlan | null;
  brokers: PlanResponse['brokers'];
  onDone: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const [monthly, setMonthly] = useState(plan ? (plan.monthly_cents / 100).toFixed(2) : '');
  const [limit, setLimit] = useState(plan?.company_limit_pct ? trimmed(plan.company_limit_pct) : '');
  const [broker, setBroker] = useState(plan?.broker ?? 'gbm');
  const [targets, setTargets] = useState(() =>
    (plan?.targets ?? [EMPTY]).map((row, key) => ({ ...row, target_pct: row.target_pct && trimmed(row.target_pct), key })));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: putPlan,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.investments.planAll() });
      onDone();
    },
  });
  const edit = (key: number, change: Partial<PlanTarget>) =>
    setTargets((rows) => rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const total = targets.reduce((sum, row) => sum + (hundredths(row.target_pct) || 0), 0) / 100;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const monthlyCents = decimalToCents(monthly);
    if (monthlyCents === null) return setError('Escribe tu aportación mensual, por ejemplo 1500.');
    if (limit.trim() && !(hundredths(limit) > 0 && hundredths(limit) <= 10_000)) return setError('El límite por empresa va de 0.01 a 100, o vacío.');
    if (targets.some((row) => !row.symbol.trim() || !(hundredths(row.target_pct) > 0))) return setError('Cada instrumento necesita una clave y un porcentaje mayor que cero.');
    if (total !== 100) return setError(`Tu mezcla suma ${total}%. Debe sumar 100%.`);
    setError(null);
    save.mutate({
      monthly_cents: monthlyCents, company_limit_pct: limit.trim() || null, broker,
      targets: targets.map(({ symbol, instrument_type, sleeve, target_pct }) => ({ symbol: symbol.trim().toUpperCase(), instrument_type, sleeve, target_pct: target_pct.trim() })),
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${id}-monthly`} className={LABEL}>Aportación mensual (MXN)</label>
          <input id={`${id}-monthly`} inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`${id}-broker`} className={LABEL}>Casa de bolsa</label>
          <select id={`${id}-broker`} value={broker} onChange={(e) => setBroker(e.target.value)} className={FIELD}>
            {brokers.map((row) => <option key={row.key} value={row.key}>{row.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-limit`} className={LABEL}>Avisar si una empresa pesa más de (%)</label>
          <input id={`${id}-limit`} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} className={FIELD} />
        </div>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-ink">Tu mezcla objetivo</legend>
        <p className="text-sm text-ink-secondary">Indizada es la parte que compra un mercado completo con fondos. Patrimonial es la de empresas que tú eliges.</p>
        {targets.map((row, index) => (
          <div key={row.key} className="grid grid-cols-2 items-end gap-3 border-t border-hairline/50 pt-3 sm:grid-cols-[1fr_1.3fr_1fr_0.7fr_auto]">
            <input aria-label={`Clave del instrumento ${index + 1}`} placeholder="Clave" value={row.symbol} maxLength={32} onChange={(e) => edit(row.key, { symbol: e.target.value })} className={FIELD} />
            <select aria-label={`Tipo del instrumento ${index + 1}`} value={row.instrument_type} onChange={(e) => edit(row.key, { instrument_type: e.target.value as InstrumentType })} className={FIELD}>
              {Object.entries(INSTRUMENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select aria-label={`Parte del instrumento ${index + 1}`} value={row.sleeve} onChange={(e) => edit(row.key, { sleeve: e.target.value as Sleeve })} className={FIELD}>
              <option value="indizada">Indizada</option>
              <option value="patrimonial">Patrimonial</option>
            </select>
            <input aria-label={`Porcentaje del instrumento ${index + 1}`} placeholder="%" inputMode="decimal" value={row.target_pct} onChange={(e) => edit(row.key, { target_pct: e.target.value })} className={FIELD} />
            <button type="button" aria-label={`Quitar instrumento ${index + 1}`} disabled={targets.length === 1} onClick={() => setTargets((rows) => rows.filter((other) => other.key !== row.key))} className={BUTTON}>Quitar</button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={targets.length >= 30} onClick={() => setTargets((rows) => [...rows, { ...EMPTY, key: Math.max(...rows.map((row) => row.key)) + 1 }])} className={BUTTON}>Agregar instrumento</button>
          <span className="text-sm tabular-nums text-ink-secondary">Suma: {total}% de 100%</span>
        </div>
      </fieldset>
      {error ?? save.error ? (
        <p role="alert" className="text-sm text-status-critical">{error ?? apiErrorDetail(save.error, 'No se pudo guardar tu plan.')}</p>
      ) : null}
      <div className="flex gap-3">
        <button type="submit" className={BUTTON} disabled={save.isPending}>Guardar plan</button>
        {onCancel ? <button type="button" onClick={onCancel} className={BUTTON}>Cancelar</button> : null}
      </div>
    </form>
  );
}
