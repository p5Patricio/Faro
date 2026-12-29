import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconFlask, IconTrash } from '@tabler/icons-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { cn } from '../../lib/cn.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { BASE_CURRENCY, formatCents, formatDateOnly, formatShortDate } from '../finance/lib/format.ts';
import { addTrade, createPortfolio, deletePortfolio, deleteTrade, getPortfolio, listPortfolios, type SimDetail, type SimPortfolio } from './api.ts';
import { CompareChart } from './CompareChart.tsx';
import { DosingPanel } from './DosingPanel.tsx';
import { ProjectionPanel } from './ProjectionPanel.tsx';
import { ValuationPanel } from './ValuationPanel.tsx';

const FIELD = 'mt-1.5 h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus-ring focus:border-cobalt/50';
const LABEL = 'block text-xs font-medium text-ink-muted';
const BUTTON =
  'inline-flex h-11 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-4 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus-ring disabled:opacity-50';
const money = (cents: number) => formatCents(cents, BASE_CURRENCY);

function NewPortfolioForm({ onCreated }: { onCreated: (id: string) => void }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: createPortfolio });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError('Ponle un nombre, por ejemplo «FIBRAs a 5 años».');
    try {
      const created = await mutation.mutateAsync(name.trim());
      await queryClient.invalidateQueries({ queryKey: queryKeys.simulator.portfolios() });
      setName('');
      setError(null);
      onCreated(created.id);
    } catch (caught) {
      setError(apiErrorDetail(caught, 'No se pudo crear la simulación.'));
    }
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
      <div className="min-w-[14rem] flex-1">
        <label htmlFor={`${id}-name`} className={LABEL}>Nueva simulación</label>
        <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="FIBRAs a 5 años" className={FIELD} />
      </div>
      <button type="submit" className={BUTTON} disabled={mutation.isPending}>Crear</button>
      {error ? <p role="alert" className="w-full text-sm text-status-critical">{error}</p> : null}
    </form>
  );
}

function TradeForm({ portfolioId }: { portfolioId: string }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [ticker, setTicker] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [tradeDate, setTradeDate] = useState(() => formatDateOnly());
  const [quantity, setQuantity] = useState('');
  const [fee, setFee] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: (payload: Parameters<typeof addTrade>[1]) => addTrade(portfolioId, payload) });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ticker.trim() || !(Number(quantity) > 0)) return setError('Escribe la clave del activo y una cantidad mayor a cero.');
    try {
      await mutation.mutateAsync({
        ticker: ticker.trim(), side, trade_date: tradeDate, quantity, fee_cents: Math.round(Number(fee || 0) * 100),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.simulator.all });
      setTicker('');
      setQuantity('');
      setFee('');
      setError(null);
    } catch (caught) {
      setError(apiErrorDetail(caught, 'No se pudo registrar la operación.'));
    }
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-ticker`} className={LABEL}>Clave (ej. SPY, FUNO11.MX)</label>
        <input id={`${id}-ticker`} value={ticker} onChange={(e) => setTicker(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${id}-side`} className={LABEL}>Operación</label>
        <select id={`${id}-side`} value={side} onChange={(e) => setSide(e.target.value as 'buy' | 'sell')} className={FIELD}>
          <option value="buy">Compra</option>
          <option value="sell">Venta</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-date`} className={LABEL}>Fecha</label>
        <input id={`${id}-date`} type="date" value={tradeDate} max={formatDateOnly()} onChange={(e) => setTradeDate(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${id}-qty`} className={LABEL}>Cantidad</label>
        <input id={`${id}-qty`} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${id}-fee`} className={LABEL}>Comisión (MXN)</label>
        <input id={`${id}-fee`} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" className={FIELD} />
      </div>
      <div className="flex items-center gap-3 sm:col-span-6">
        <button type="submit" className={BUTTON} disabled={mutation.isPending}>Registrar</button>
        <p className="text-xs text-ink-muted">Se usa el precio de cierre real de esa fecha, convertido a pesos con el tipo de cambio del día.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-6">{error}</p> : null}
    </form>
  );
}

function Tile({ label, value, tone, hint }: { label: string; value: string; tone?: 'good' | 'bad'; hint?: string }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-surface p-4">
      <p className="text-xs text-ink-secondary">{label}</p>
      <p className={cn('mt-1 text-xl font-semibold tabular-nums', tone === 'good' ? 'text-status-good' : tone === 'bad' ? 'text-status-critical' : 'text-ink')}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function PortfolioDetail({ data, onDeleted }: { data: SimDetail; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const id = data.portfolio.id;
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.simulator.all });
  const removeTrade = async (tradeId: string) => {
    try {
      await deleteTrade(id, tradeId);
      setError(null);
      await refresh();
    } catch (caught) {
      setError(apiErrorDetail(caught, 'No se pudo borrar la operación.'));
    }
  };
  const removePortfolio = async () => {
    if (!window.confirm(`¿Borrar la simulación «${data.portfolio.name}» y sus operaciones?`)) return;
    await deletePortfolio(id);
    // Drop it from the list first so nothing observes (and refetches) the deleted portfolio.
    queryClient.setQueryData<SimPortfolio[]>(queryKeys.simulator.portfolios(), (list) => list?.filter((item) => item.id !== id));
    onDeleted();
    queryClient.removeQueries({ queryKey: queryKeys.simulator.portfolio(id) });
    queryClient.removeQueries({ queryKey: ['simulator', 'projection', id] });
    queryClient.removeQueries({ queryKey: queryKeys.simulator.valuation(id) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.simulator.portfolios() });
  };
  const summary = data.summary;
  return (
    <div className="space-y-4">
      {summary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label={`Vale hoy (${formatShortDate(summary.as_of)})`}
            value={money(summary.value_cents)}
            hint={summary.dividends_cents > 0 ? `Incluye ${money(summary.dividends_cents)} de dividendos en efectivo` : undefined}
          />
          <Tile label="Dinero que pusiste" value={money(summary.invested_cents)} />
          <Tile
            label="Ganancia o pérdida"
            value={`${money(summary.gain_cents)}${summary.gain_pct === null ? '' : ` (${summary.gain_pct > 0 ? '+' : ''}${summary.gain_pct}%)`}`}
            tone={summary.gain_cents >= 0 ? 'good' : 'bad'}
          />
          <Tile label="Mismo dinero en el S&P 500" value={money(summary.benchmarks['^GSPC'])} />
        </div>
      ) : null}
      <Panel title="Tu simulación contra los índices">
        <CompareChart series={data.series} />
      </Panel>
      {summary ? <ProjectionPanel portfolioId={id} /> : null}
      {data.trades.length > 0 ? <ValuationPanel portfolioId={id} /> : null}
      <Panel title="Registrar compra o venta">
        <TradeForm portfolioId={id} />
      </Panel>
      <Panel title="Operaciones" actions={
        <button type="button" onClick={removePortfolio} className="text-xs font-medium text-status-critical hover:underline">Borrar simulación</button>
      }>
        {data.trades.length === 0 ? (
          <p className="text-sm text-ink-secondary">Aún no registras operaciones. Empieza con una compra, puede ser de una fecha pasada.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-muted">
              <tr><th className="py-1 font-medium">Fecha</th><th className="font-medium">Operación</th><th className="font-medium">Clave</th><th className="text-right font-medium">Cantidad</th><th><span className="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody className="divide-y divide-hairline/60">
              {data.trades.map((trade) => (
                <tr key={trade.id}>
                  <td className="py-2">{formatShortDate(trade.trade_date)}</td>
                  <td>{trade.side === 'buy' ? 'Compra' : 'Venta'}</td>
                  <td className="font-mono">{trade.ticker}</td>
                  <td className="text-right tabular-nums">{trade.quantity}</td>
                  <td className="text-right">
                    <button type="button" aria-label={`Borrar ${trade.side === 'buy' ? 'compra' : 'venta'} de ${trade.ticker}`} onClick={() => void removeTrade(trade.id)} className="rounded p-1 text-ink-muted hover:text-status-critical focus-ring">
                      <IconTrash size={16} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error ? <p role="alert" className="mt-2 text-sm text-status-critical">{error}</p> : null}
      </Panel>
      <p className="text-xs text-ink-muted">{data.disclaimer}</p>
    </div>
  );
}

/** Hypothetical portfolios priced with real daily closes, against the same money in the S&P 500 and the IPC. */
export function SimulatorPage() {
  const portfolios = useQuery({ queryKey: queryKeys.simulator.portfolios(), queryFn: listPortfolios });
  const [selected, setSelected] = useState<string | null>(null);
  const list = portfolios.data ?? [];
  const activeId = selected && list.some((item) => item.id === selected) ? selected : (list[0]?.id ?? null);
  const detail = useQuery({
    queryKey: queryKeys.simulator.portfolio(activeId ?? ''),
    queryFn: () => getPortfolio(activeId!),
    enabled: activeId !== null,
  });
  if (portfolios.isLoading) return <SkeletonLines rows={4} />;
  if (portfolios.error) {
    return <EmptyState variant="error" title="No se pudo cargar el simulador" hint={apiErrorDetail(portfolios.error, 'Intenta de nuevo más tarde.')} />;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">
        Prueba compras sin arriesgar dinero: registra lo que comprarías (hoy o en una fecha pasada) y mira cómo le va día con día
        contra el mismo dinero en el S&amp;P 500 y el IPC.
      </p>
      <Panel title="Tus simulaciones" icon={<IconFlask size={16} aria-hidden="true" className="text-cobalt" />}>
        <div className="space-y-4">
          {list.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Elegir simulación">
              {list.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === activeId}
                  onClick={() => setSelected(item.id)}
                  className={cn('rounded-lg border px-3 py-1.5 text-sm focus-ring', item.id === activeId ? 'border-cobalt/50 bg-cobalt/10 text-cobalt' : 'border-hairline text-ink-secondary hover:text-ink')}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : null}
          <NewPortfolioForm onCreated={setSelected} />
        </div>
      </Panel>
      {activeId === null ? null : detail.isLoading ? (
        <SkeletonLines rows={6} />
      ) : detail.error ? (
        <EmptyState variant="error" title="No se pudo calcular la simulación" hint={apiErrorDetail(detail.error, 'Intenta de nuevo más tarde.')} />
      ) : detail.data ? (
        <PortfolioDetail data={detail.data} onDeleted={() => setSelected(null)} />
      ) : null}
      <DosingPanel />
    </div>
  );
}
