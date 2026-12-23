import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { BUTTON, FIELD, LABEL, formatDay, money } from '../../../lib/formStyles.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { getTaxCalendar, postDeductions, postDiscrepancy, type Deductions, type Discrepancy } from '../lib/insights.ts';
import { useFinanceSpace } from '../space.ts';

const LINK = 'focus-ring rounded text-cobalt underline';
const STATUS_LABELS: Record<string, string> = {
  VERIFICADO: 'Fecha oficial',
  INFERIDO: 'Calculada con la ley',
  REPORTADO: 'Sin confirmar',
  NO_VERIFICADO: 'Sin confirmar',
};
const daysLeft = (days: number) => (days === 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`);

function CalendarCard() {
  const [macro, setMacro] = useState(false);
  const query = useQuery({ queryKey: queryKeys.taxCalendar(), queryFn: getTaxCalendar });
  if (query.isPending) return <SkeletonLines rows={4} />;
  if (query.error) {
    return <MissingData reason={apiErrorDetail(query.error, 'No se pudo cargar el calendario.')} onRetry={() => void query.refetch()} />;
  }
  const events = query.data.events.filter((event) => macro || event.kind === 'fiscal');
  return (
    <Panel title="Próximas fechas">
      <label className="flex items-center gap-2 text-sm text-ink-secondary">
        <input type="checkbox" checked={macro} onChange={(e) => setMacro(e.target.checked)} />
        Mostrar también Banxico, la Fed e inflación
      </label>
      {events.length === 0 ? <p className="mt-3 text-sm text-ink-secondary">No hay fechas en los próximos 4 meses.</p> : (
        <ul className="mt-3 divide-y divide-hairline/60">
          {events.map((event) => (
            <li key={`${event.date}-${event.title}`} className="py-2 text-sm text-ink">
              <strong className="font-semibold">{formatDay(event.date)}</strong> ({daysLeft(event.days_left)}): {event.title}
              <span className="block text-xs text-ink-muted">
                {STATUS_LABELS[event.status] ?? event.status} ·{' '}
                <a className={LINK} href={event.source_url} target="_blank" rel="noreferrer">Fuente</a>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-muted">{query.data.note}</p>
    </Panel>
  );
}

function DeductionsResult({ data }: { data: Deductions }) {
  const used = data.cap && data.cap.cap_cents > 0 ? Math.min(100, Math.round((data.used_cents / data.cap.cap_cents) * 100)) : null;
  return (
    <section aria-label="Tope de deducciones" className="space-y-3">
      {data.cap ? (
        <div>
          <p className="text-xl font-semibold text-ink">Te quedan {money(data.remaining_cents ?? 0)} por deducir en {data.year}</p>
          <p className="text-sm text-ink-secondary">
            Llevas {money(data.used_cents)} de {money(data.cap.cap_cents)}. Tu tope sale de{' '}
            {data.cap.limited_by === 'ingresos' ? 'el 15% de tus ingresos' : '5 UMA anuales'}.
          </p>
          {used !== null ? (
            <div role="progressbar" aria-label="Tope usado" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 rounded bg-inset">
              <div className="h-2 rounded bg-cobalt" style={{ width: `${used}%` }} />
            </div>
          ) : null}
        </div>
      ) : <MissingData reason={data.reason} />}
      <ul className="space-y-1 text-sm text-ink">
        {data.by_use.map((row) => (
          <li key={row.uso_cfdi}>
            {row.label}: {money(row.total_cents)}
            {row.outside_cap_reason ? <span className="block text-xs text-ink-muted">Fuera del tope. {row.outside_cap_reason}</span> : null}
          </li>
        ))}
      </ul>
      {data.cash_excluded_cents > 0 ? (
        <p className="text-sm text-ink-secondary">No se cuentan {money(data.cash_excluded_cents)} de gastos médicos pagados en efectivo.</p>
      ) : null}
      {data.other_currency_count > 0 ? (
        <p className="text-sm text-ink-secondary">No se cuentan {data.other_currency_count} facturas en otra moneda.</p>
      ) : null}
      {data.sources.filter((source) => source.status !== 'verificado').map((source) => (
        <p key={source.key} className="text-xs text-ink-muted">Dato por confirmar: {source.note}</p>
      ))}
      <p className="text-xs text-ink-muted">{data.note}</p>
    </section>
  );
}

function DiscrepancyResult({ data }: { data: Discrepancy }) {
  return (
    <section aria-label="Gastos contra ingresos declarados" className="space-y-2">
      <p className="text-xl font-semibold text-ink">
        {data.outflows_exceed_income
          ? `Tus salidas registradas superan lo declarado por ${money(data.difference_cents)}`
          : 'Tus salidas registradas no superan lo declarado'}
      </p>
      <p className="text-sm text-ink-secondary">
        Salidas: {money(data.outflows_cents)}. Declarado: {money(data.declared_income_cents)}. Ingresos registrados en Faro:{' '}
        {money(data.recorded_income_cents)}.
        {data.net_invested_cents !== null ? ` Inversión neta del año: ${money(data.net_invested_cents)}.` : ''}
      </p>
      {data.unconverted_transactions > 0 ? (
        <p className="text-sm text-ink-secondary">{data.unconverted_transactions} movimientos sin tipo de cambio no se sumaron.</p>
      ) : null}
      <p className="text-xs text-ink-muted">
        {data.note} <a className={LINK} href={data.source_url} target="_blank" rel="noreferrer">Leer la ley</a>
      </p>
    </section>
  );
}

/** Dates, deduction cap and yearly outflows. The amounts typed here are never stored. */
export function TaxPanel() {
  const id = useId();
  const { space } = useFinanceSpace();
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [income, setIncome] = useState('');
  const [invest, setInvest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useMutation({
    mutationFn: async (input: { year: number; cents: number }) => {
      const [deductions, discrepancy] = await Promise.all([
        postDeductions({ year: input.year, total_income_cents: input.cents }),
        postDiscrepancy(space, { year: input.year, declared_income_cents: input.cents, include_investments: invest }),
      ]);
      return { deductions, discrepancy };
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const cents = Math.round(Number(income) * 100);
    if (income.trim() === '' || !(cents >= 0) || !/^20\d\d$/.test(year)) return setError('Escribe el año y tus ingresos totales, por ejemplo 350000.');
    setError(null);
    check.mutate({ year: Number(year), cents });
  };
  return (
    <div className="space-y-4">
      <CalendarCard />
      <Panel title="Deducciones y gastos del año">
        <form onSubmit={submit} noValidate className="grid items-end gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${id}-year`} className={LABEL}>Año</label>
            <input id={`${id}-year`} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label htmlFor={`${id}-income`} className={LABEL}>Ingresos totales del año (MXN)</label>
            <input id={`${id}-income`} inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} className={FIELD} aria-describedby={`${id}-hint`} />
          </div>
          <button type="submit" className={BUTTON} disabled={check.isPending}>Revisar</button>
          <p id={`${id}-hint`} className="text-xs text-ink-muted sm:col-span-3">Lo que declaraste o vas a declarar, incluidos los exentos. No se guarda.</p>
          <label className="flex items-center gap-2 text-sm text-ink-secondary sm:col-span-3">
            <input type="checkbox" checked={invest} onChange={(e) => setInvest(e.target.checked)} />
            Sumar mis inversiones a las salidas (déjalo sin marcar si ya las registraste como gasto)
          </label>
          {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-3">{error}</p> : null}
        </form>
        {check.error ? <p role="alert" className="mt-3 text-sm text-status-critical">{apiErrorDetail(check.error, 'No se pudo revisar el año.')}</p> : null}
        {check.data ? (
          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            <DeductionsResult data={check.data.deductions} />
            <DiscrepancyResult data={check.data.discrepancy} />
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
