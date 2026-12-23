import { useId, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { IconRobot } from '@tabler/icons-react';
import { Panel } from '../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { formatDateOnly } from '../finance/lib/format.ts';
import { runBot, type BrokerKey, type RunRequest, type Strategy } from './api.ts';
import { BotRunResult } from './BotRunResult.tsx';
import { BrokerCosts } from './BrokerCosts.tsx';
import { FIELD, LABEL } from '../../lib/formStyles.ts';

const STRATEGIES: Record<Strategy, { label: string; rule: string }> = {
  trend: { label: 'Tendencia', rule: 'Tiene cada activo solo mientras cotiza arriba de su promedio de 200 días.' },
  momentum: { label: 'Impulso', rule: 'Tiene la mitad de los activos que más subió en los últimos 6 meses.' },
  rebalance: { label: 'Rebalanceo', rule: 'Mantiene partes iguales: vende un poco de lo que subió y compra lo que bajó.' },
  model: { label: 'Modelos de Faro', rule: 'Sigue las señales guardadas de los modelos y las revisa a diario.' },
};
const BROKERS: Record<BrokerKey, string> = { gbm: 'GBM', ibkr: 'Interactive Brokers', alpaca: 'Alpaca', bitso: 'Bitso (cripto)' };

const EXAMPLES = [
  { label: 'ETFs', tickers: 'SPY, QQQ, VEA, VWO, BND, GLD' },
  { label: 'FIBRAS', tickers: 'FUNO11.MX, FMTY14.MX, DANHOS13.MX, FIBRAPL14.MX, FIBRAMQ12.MX, FIHO12.MX' },
  { label: 'Acciones de EE. UU.', tickers: 'AAPL, MSFT, JPM, XOM, KO, JNJ' },
];

function RunForm({ pending, onRun }: { pending: boolean; onRun: (request: RunRequest) => void }) {
  const id = useId();
  const [tickers, setTickers] = useState(EXAMPLES[0].tickers);
  const [strategy, setStrategy] = useState<Strategy>('trend');
  const [broker, setBroker] = useState<BrokerKey>('gbm');
  const [capital, setCapital] = useState('100000');
  const [start, setStart] = useState('2021-01-01');
  const [frequency, setFrequency] = useState<RunRequest['frequency']>('monthly');
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const list = tickers.split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);
    if (list.length < 1 || list.length > 10) return setError('Escribe entre 1 y 10 claves separadas por coma.');
    if (!(Number(capital) >= 1000)) return setError('El capital mínimo es de $1,000.');
    if (!start) return setError('Elige desde qué fecha simular.');
    setError(null);
    onRun({ tickers: list, strategy, broker, capital_cents: Math.round(Number(capital) * 100), start, frequency });
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-4">
        <label htmlFor={`${id}-tickers`} className={LABEL}>Claves separadas por coma (un solo mercado)</label>
        <input id={`${id}-tickers`} value={tickers} onChange={(e) => setTickers(e.target.value)} className={FIELD} />
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-muted" role="group" aria-label="Ejemplos de claves">
          Ejemplos:
          {EXAMPLES.map((example) => (
            <button key={example.label} type="button" onClick={() => setTickers(example.tickers)} className="rounded py-1 font-medium text-cobalt hover:underline focus-ring">
              {example.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-broker`} className={LABEL}>Broker</label>
        <select id={`${id}-broker`} value={broker} onChange={(e) => setBroker(e.target.value as BrokerKey)} className={FIELD}>
          {Object.entries(BROKERS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-strategy`} className={LABEL}>Estrategia</label>
        <select id={`${id}-strategy`} aria-describedby={`${id}-rule`} value={strategy} onChange={(e) => setStrategy(e.target.value as Strategy)} className={FIELD}>
          {Object.entries(STRATEGIES).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-frequency`} className={LABEL}>Revisar</label>
        <select id={`${id}-frequency`} value={frequency} disabled={strategy === 'model'} onChange={(e) => setFrequency(e.target.value as RunRequest['frequency'])} className={FIELD}>
          <option value="monthly">Cada mes</option>
          <option value="weekly">Cada semana</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-capital`} className={LABEL}>Capital (MXN)</label>
        <input id={`${id}-capital`} inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value)} className={FIELD} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-start`} className={LABEL}>Desde</label>
        <input id={`${id}-start`} type="date" value={start} max={formatDateOnly()} onChange={(e) => setStart(e.target.value)} className={FIELD} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-6">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-4 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus-ring disabled:opacity-50"
        >
          {pending ? 'Simulando…' : 'Simular'}
        </button>
        <p id={`${id}-rule`} className="text-xs text-ink-muted">{STRATEGIES[strategy].rule}</p>
      </div>
      {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-6">{error}</p> : null}
    </form>
  );
}

/** Rule-based bots over real closes and real broker rates. It never sends an order. */
export function BotLabPage() {
  const run = useMutation({ mutationFn: runBot });
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">
        Prueba estrategias automáticas con precios reales y las comisiones de cada broker, sin arriesgar dinero ni enviar órdenes.
      </p>
      <BrokerCosts />
      <Panel title="Probar un bot" icon={<IconRobot size={16} aria-hidden="true" className="text-cobalt" />}>
        <RunForm pending={run.isPending} onRun={(request) => run.mutate(request)} />
        {run.error ? (
          <p role="alert" className="mt-3 text-sm text-status-critical">{apiErrorDetail(run.error, 'No se pudo hacer la simulación.')}</p>
        ) : null}
      </Panel>
      {run.data ? <BotRunResult result={run.data} /> : null}
    </div>
  );
}
