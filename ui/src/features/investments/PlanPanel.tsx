import { useId, useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MissingData } from '../../components/ui/MissingData.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BODY, BUTTON, FIELD, HEAD, LABEL, formatDay, money } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { PlanForm } from './PlanForm.tsx';
import { decimalToCents, getPlan, type InvestmentPlan, type PlanRow, type PlanStatus } from './api.ts';

const SLEEVES = { indizada: 'Indizada', patrimonial: 'Patrimonial' };
const share = (value: number | null) => (value === null ? 'Sin dato' : `${value}%`);

function purchase({ buy_mxn_cents: cents, units, instrument_type: type }: PlanRow) {
  if (cents === null) return 'Sin dato';
  if (cents === 0) return 'Nada este mes';
  if (units === null) return `${money(cents)} (sin precio para calcular títulos)`;
  return `${units} ${type === 'cripto' ? 'unidades' : units === '1' ? 'título' : 'títulos'} · ${money(cents)}`;
}

function Notices({ status, plan }: { status: PlanStatus; plan: InvestmentPlan }) {
  const notices = [
    ...status.heavy_companies.map((row) => `${row.symbol} pesa ${row.pct}% de todo lo que tienes, más que tu límite de ${Number(plan.company_limit_pct)}%.`),
    ...status.same_index.map((row) => `${row.symbols.join(' y ')} siguen el mismo índice (${row.index}): tener los dos no diversifica más.`),
    ...(status.outside.length > 0 ? [`Fuera de tu plan: ${status.outside.map((row) => row.symbol).join(', ')}. No cuentan en los porcentajes.`] : []),
  ];
  if (notices.length === 0) return null;
  return <ul className="space-y-1 text-sm text-ink-secondary">{notices.map((text) => <li key={text}>{text}</li>)}</ul>;
}

function Status({ status, plan }: { status: PlanStatus; plan: InvestmentPlan }) {
  const oldest = status.rows.map((row) => row.price_date).filter((day) => day !== null).sort()[0];
  return (
    <div className="space-y-4">
      {status.unknown_symbols.length > 0 ? (
        <p className="text-sm text-status-warning">
          No se puede repartir todavía: falta saber cuánto vale {status.unknown_symbols.join(', ')}. Revisa su aviso en Posiciones o escribe su precio.
        </p>
      ) : null}
      <p className="text-sm text-ink-secondary">
        {status.sleeves.map((row) => `${SLEEVES[row.key]}: ${share(row.current_pct)} hoy, objetivo ${row.target_pct}%`).join(' · ')}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm text-ink tabular-nums">
          <thead className={HEAD}>
            <tr><th scope="col">Instrumento</th><th scope="col">Objetivo</th><th scope="col">Hoy</th><th scope="col">Comprar</th><th scope="col">Después</th></tr>
          </thead>
          <tbody className={BODY}>
            {status.rows.map((row) => (
              <tr key={row.symbol}>
                <th scope="row" className="py-2 pr-4 text-left font-medium">{row.symbol}<span className="block text-xs font-normal text-ink-muted">{SLEEVES[row.sleeve]}</span></th>
                <td>{row.target_pct}%</td>
                <td>{share(row.current_pct)}</td>
                <td>{purchase(row)}</td>
                <td>{share(row.after_pct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {status.leftover_mxn_cents !== null ? (
        <p className="text-sm text-ink">
          Comisión estimada: {money(status.fee_mxn_cents)}. Te quedan {money(status.leftover_mxn_cents)} en efectivo para la próxima compra.
        </p>
      ) : null}
      {status.broker_costs.length > 0 ? (
        <div className="text-sm text-ink-secondary">
          <h3 className="text-xs font-medium text-ink-muted">Costo de estas compras en cada casa de bolsa</h3>
          <ul className="mt-1 space-y-1">
            {status.broker_costs.map((row) => (
              <li key={row.key}>{row.label}: {money(row.cost_mxn_cents)}{row.missing_symbols.length > 0 ? `, sin contar ${row.missing_symbols.join(', ')}` : ''}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Notices status={status} plan={plan} />
      {oldest ? <p className="text-xs text-ink-muted">Precios del {formatDay(oldest)} o más recientes.</p> : null}
    </div>
  );
}

/** Target mix against reality, and how to split new money by buying only. */
export function PlanPanel() {
  const id = useId();
  const [amount, setAmount] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.investments.plan(amount),
    queryFn: ({ signal }) => getPlan(amount, signal),
    placeholderData: keepPreviousData,
  });
  if (query.isPending) return <SkeletonLines rows={3} />;
  if (query.error) {
    return (
      <Panel title="Mi plan de inversión">
        <MissingData reason={apiErrorDetail(query.error, 'No se pudo leer tu plan.')} onRetry={() => void query.refetch()} />
      </Panel>
    );
  }
  const { plan, status, brokers, disclaimer } = query.data;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const cents = text === null ? amount : decimalToCents(text);
    if (text !== null && cents === null) return setError('Escribe un monto, por ejemplo 1500.');
    setError(null);
    setAmount(cents);
  };
  const reset = () => { setEditing(false); setAmount(null); setText(null); };
  if (!plan || !status || editing) {
    return (
      <Panel title="Mi plan de inversión">
        <PlanForm plan={plan} brokers={brokers} onDone={reset} onCancel={plan ? () => setEditing(false) : undefined} />
      </Panel>
    );
  }
  return (
    <Panel title="Mi plan de inversión" actions={<button type="button" onClick={() => setEditing(true)} className={BUTTON}>Editar plan</button>}>
      <form onSubmit={submit} noValidate className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`${id}-amount`} className={LABEL}>Dinero para invertir (MXN)</label>
          <input id={`${id}-amount`} inputMode="decimal" value={text ?? (plan.monthly_cents / 100).toFixed(2)} onChange={(e) => setText(e.target.value)} className={FIELD} />
        </div>
        <button type="submit" className={BUTTON} disabled={query.isFetching}>Repartir</button>
      </form>
      {error ? <p role="alert" className="mb-3 text-sm text-status-critical">{error}</p> : null}
      <Status status={status} plan={plan} />
      <p className="mt-3 text-xs text-ink-muted">{disclaimer}</p>
    </Panel>
  );
}
