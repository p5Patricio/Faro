import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import { Panel } from '../../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { BUTTON, FIELD, LABEL, formatDay, money } from '../../../lib/formStyles.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { getPositions } from '../../investments/api.ts';
import { runCrisis, type CrisisResult, type Drill } from '../lib/insights.ts';
import { DEFAULT_SPACE, useFinanceSpace } from '../space.ts';

const INDEX_NAMES: Record<string, string> = { '^GSPC': 'S&P 500', '^MXX': 'IPC' };
const months = (count: number) => (count === 1 ? '1 mes' : `${count} meses`);

function verdict(drill: Drill): string {
  if (drill.runs_out_month === null) return 'Aguantas 2 años o más';
  if (drill.runs_out_month === 0) return 'No alcanza desde el inicio';
  return `El dinero se acaba en el mes ${drill.runs_out_month}`;
}

function DrillCard({ title, drill }: { title: string; drill: Drill }) {
  const top = Math.max(1, ...drill.timeline.map((row) => row.cash_cents + row.investments_cents));
  return (
    <section aria-label={title} className="rounded-lg border border-hairline/70 bg-surface p-4">
      <h3 className="text-xs text-ink-secondary">{title} ({money(drill.spending_cents)} al mes)</h3>
      <p className="mt-1 text-xl font-semibold text-ink">{verdict(drill)}</p>
      <p className="mt-1 text-xs text-ink-muted">
        {drill.first_sale_month === null
          ? 'No tendrías que vender inversiones.'
          : `Empezarías a vender inversiones en el mes ${drill.first_sale_month}: ${money(drill.sold_cents)} en total.`}
      </p>
      <div aria-hidden="true" className="mt-4 flex h-20 items-end gap-0.5">
        {drill.timeline.map((row) => (
          <div key={row.month} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <div className="bg-violet/60" style={{ height: `${(row.investments_cents / top) * 100}%` }} />
            <div className="bg-cobalt" style={{ height: `${(row.cash_cents / top) * 100}%` }} />
          </div>
        ))}
      </div>
      <p aria-hidden="true" className="mt-1 text-xs text-ink-muted">Dinero disponible (azul) e inversiones (morado), mes a mes.</p>
    </section>
  );
}

function Result({ result }: { result: CrisisResult }) {
  if (!result.data_sufficient || !result.usual) return <MissingData reason={result.reason} />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <DrillCard title="Si gastas como siempre" drill={result.usual} />
        {result.essentials ? <DrillCard title="Si recortas a lo esencial" drill={result.essentials} /> : null}
      </div>
      <p className="text-xs text-ink-muted">
        Partes de {money(result.cash_cents ?? 0)} disponibles y un ingreso de {money(result.income_cents ?? 0)} al mes, según tus
        últimos {months(result.months_used ?? 0)} con movimientos. {result.note}
      </p>
    </div>
  );
}

const toCents = (value: string) => Math.round(Number(value || 0) * 100);

/** "What if I lose my income and the market falls": nothing typed here is stored. */
export function CrisisPanel() {
  const id = useId();
  const { space } = useFinanceSpace();
  const positions = useQuery({ queryKey: queryKeys.investments.positions(), queryFn: ({ signal }) => getPositions(signal), enabled: space === DEFAULT_SPACE });
  const known = space === DEFAULT_SPACE ? positions.data?.valuation?.value_mxn_cents : null;
  const [incomeDrop, setIncomeDrop] = useState('100');
  const [gap, setGap] = useState('6');
  const [marketDrop, setMarketDrop] = useState('30');
  const [extra, setExtra] = useState('');
  const [invested, setInvested] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const investedValue = invested ?? (known ? (known / 100).toFixed(2) : '');
  const drill = useMutation({ mutationFn: (input: Parameters<typeof runCrisis>[1]) => runCrisis(space, input) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const within = (value: string, low: number, high: number) =>
      value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= low && Number(value) <= high;
    if (!within(incomeDrop, 0, 100) || !within(gap, 1, 24) || !within(marketDrop, 0, 95)) {
      return setError('Revisa los porcentajes y los meses: usa números enteros, de 1 a 24 meses.');
    }
    if (!(toCents(extra) >= 0) || !(toCents(investedValue) >= 0)) return setError('Los montos deben ser números positivos.');
    setError(null);
    drill.mutate({
      income_drop_pct: Number(incomeDrop), months_without_income: Number(gap), market_drop_pct: Number(marketDrop),
      extra_expense_cents: toCents(extra), investments_cents: toCents(investedValue),
    });
  };
  const fields = [
    { key: 'income', label: 'Tu ingreso baja (%)', value: incomeDrop, set: setIncomeDrop },
    { key: 'gap', label: 'Durante (meses)', value: gap, set: setGap },
    { key: 'market', label: 'La bolsa cae (%)', value: marketDrop, set: setMarketDrop },
    { key: 'extra', label: 'Gasto imprevisto (MXN)', value: extra, set: setExtra },
    { key: 'invested', label: 'Inversiones que podrías vender (MXN)', value: investedValue, set: setInvested },
  ];
  const falls = Object.entries(drill.data?.worst_falls ?? {}).flatMap(([ticker, fall]) => (fall ? [{ ticker, ...fall }] : []));
  return (
    <div className="space-y-4">
      <Panel title="¿Cuánto aguantarías?">
        <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {fields.map((field) => (
            <div key={field.key} className="flex flex-col justify-end">
              <label htmlFor={`${id}-${field.key}`} className={LABEL}>{field.label}</label>
              <input id={`${id}-${field.key}`} inputMode="decimal" value={field.value} placeholder="0" onChange={(e) => field.set(e.target.value)} className={FIELD} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
            <button type="submit" className={BUTTON} disabled={drill.isPending}>Hacer simulacro</button>
            <p className="text-xs text-ink-muted">No incluyas inversiones que ya marcaste como disponibles en Patrimonio: contarían doble.</p>
          </div>
          {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-2 lg:col-span-5">{error}</p> : null}
        </form>
        {drill.error ? <p role="alert" className="mt-3 text-sm text-status-critical">{apiErrorDetail(drill.error, 'No se pudo hacer el simulacro.')}</p> : null}
      </Panel>
      {drill.data ? <Result result={drill.data} /> : null}
      {falls.length > 0 ? (
        <Panel title="Para comparar: las peores caídas guardadas" dense>
          <ul className="space-y-1 text-sm text-ink-secondary">
            {falls.map((fall) => (
              <li key={fall.ticker}>
                {INDEX_NAMES[fall.ticker] ?? fall.ticker}: {fall.fall_pct}% entre el {formatDay(fall.peak_on)} y el {formatDay(fall.low_on)}
                {' '}(datos desde el {formatDay(fall.since)}).
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
