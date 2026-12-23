import { useId, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { formatShortDate } from '../finance/lib/format.ts';
import { getCosts, type Market } from './api.ts';
import { BODY, FIELD, HEAD, LABEL, money } from '../../lib/formStyles.ts';

/** Yearly cost of depositing pesos and buying at each broker, cheapest first. */
export function BrokerCosts() {
  const id = useId();
  const [amount, setAmount] = useState('5000');
  const [purchases, setPurchases] = useState('12');
  const [market, setMarket] = useState<Market>('us');
  const cents = Math.round(Number(amount) * 100);
  const times = Number(purchases);
  const valid = cents >= 10_000 && cents <= 10_000_000_000 && Number.isInteger(times) && times >= 1 && times <= 260;
  const costs = useQuery({
    queryKey: queryKeys.botLab.costs(cents, times, market),
    queryFn: () => getCosts(cents, times, market),
    enabled: valid,
    placeholderData: keepPreviousData,
  });
  return (
    <Panel title="¿Qué broker te sale más barato?">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${id}-amount`} className={LABEL}>Cuánto compras cada vez (MXN)</label>
            <input id={`${id}-amount`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label htmlFor={`${id}-times`} className={LABEL}>Compras al año</label>
            <input id={`${id}-times`} inputMode="numeric" value={purchases} onChange={(e) => setPurchases(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label htmlFor={`${id}-market`} className={LABEL}>Mercado</label>
            <select id={`${id}-market`} value={market} onChange={(e) => setMarket(e.target.value as Market)} className={FIELD}>
              <option value="us">ETFs y acciones de EE. UU.</option>
              <option value="mx">Acciones y FIBRAS de la BMV</option>
            </select>
          </div>
        </div>
        {!valid ? (
          <p role="alert" className="text-sm text-status-critical">Escribe un monto de al menos $100 y entre 1 y 260 compras al año.</p>
        ) : costs.error ? (
          <EmptyState variant="error" title="No se pudieron comparar los costos" hint={apiErrorDetail(costs.error, 'Intenta de nuevo más tarde.')} />
        ) : !costs.data ? (
          <SkeletonLines rows={3} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className={HEAD}>
                  <tr>
                    <th scope="col">Broker</th><th scope="col">Costo al año</th><th scope="col">De lo invertido</th>
                    <th scope="col">API</th><th scope="col">Tarifa</th><th scope="col">Si vives en México</th>
                  </tr>
                </thead>
                <tbody className={BODY}>
                  {costs.data.items.map((item, index) => (
                    <tr key={item.broker} className="align-top">
                      <th scope="row" className="py-2 pr-4 text-left font-medium text-ink">
                        {item.label}
                        {index === 0 ? <span className="block text-xs font-medium text-status-good">Más barato</span> : null}
                      </th>
                      <td className="tabular-nums">{money(item.yearly_cents)}</td>
                      <td className="tabular-nums">{item.pct.toFixed(2)}%</td>
                      <td>{item.has_api ? 'Sí' : 'No'}</td>
                      <td className="text-xs text-ink-secondary">
                        {item.fees}{' '}
                        {item.sources.map((source, position) => (
                          <a key={source} href={source} target="_blank" rel="noreferrer" className="mr-2 text-cobalt hover:underline">
                            Fuente {item.label}{item.sources.length > 1 ? ` ${position + 1}` : ''}
                          </a>
                        ))}
                      </td>
                      <td className="text-xs text-ink-secondary">{item.residents}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-muted">
              {costs.data.note} Tipo de cambio: {Number(costs.data.fx).toFixed(2)} pesos por dólar ({formatShortDate(costs.data.fx_date)}).
              Tarifas revisadas el {formatShortDate(costs.data.verified_on)}.
            </p>
          </>
        )}
      </div>
    </Panel>
  );
}
