import { useQuery } from '@tanstack/react-query';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { formatShortDate } from '../finance/lib/format.ts';
import { getValuation, type MetricKey } from './api.ts';

const COLUMNS: { key: MetricKey; label: string; hint: string; suffix?: string }[] = [
  { key: 'pe', label: 'P/U', hint: 'Cuántos años de utilidades pagas al precio de hoy. Más alto = más caro respecto a lo que gana.' },
  { key: 'pb', label: 'P/VL', hint: 'Precio contra el valor en libros (lo que es de los accionistas). Más alto = más caro respecto a lo que tiene.' },
  { key: 'debt_to_equity', label: 'Deuda/capital', hint: 'Deuda de largo plazo por cada peso de capital. Más alto = más endeudada.' },
  { key: 'roe', label: 'ROE', suffix: '%', hint: 'Utilidad sobre el capital de los accionistas. Más alto = saca más provecho de su capital.' },
];

const number = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
const show = (value: number | null, suffix = '') => (value === null ? 'sin dato' : `${number.format(value)}${suffix}`);

function Compare({ value, median }: { value: number | null; median: number | null }) {
  if (value === null || median === null || value === median) return null;
  return <span className="block text-[11px] text-ink-muted">{value > median ? '▲ arriba' : '▼ abajo'} de la mediana</span>;
}

/** Valuation ratios per holding against the S&P 100 median. Informational, never a recommendation. */
export function ValuationPanel({ portfolioId }: { portfolioId: string }) {
  const query = useQuery({ queryKey: queryKeys.simulator.valuation(portfolioId), queryFn: () => getValuation(portfolioId) });
  const data = query.data;
  return (
    <Panel title="¿Caro o barato? Métricas de valuación">
      {query.isLoading ? (
        <SkeletonLines rows={3} />
      ) : query.error ? (
        <p role="alert" className="text-sm text-status-critical">{apiErrorDetail(query.error, 'No se pudieron calcular las métricas.')}</p>
      ) : data ? (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th className="py-1 font-medium">Clave</th>
                  {COLUMNS.map((column) => (
                    <th key={column.key} className="text-right font-medium" title={column.hint}>{column.label}</th>
                  ))}
                  <th className="text-right font-medium">Dividendo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline/60">
                {data.items.map((item) =>
                  item.available ? (
                    <tr key={item.ticker}>
                      <td className="py-2">
                        <span className="font-mono">{item.ticker}</span>
                        {item.fiscal_year_end ? (
                          <span className="block text-[11px] text-ink-muted">Año fiscal al {formatShortDate(item.fiscal_year_end)}</span>
                        ) : null}
                      </td>
                      {COLUMNS.map((column) => (
                        <td key={column.key} className="text-right tabular-nums">
                          {show(item.metrics[column.key], column.suffix)}
                          <Compare value={item.metrics[column.key]} median={data.medians[column.key]} />
                        </td>
                      ))}
                      <td className="text-right tabular-nums">{show(item.dividend_yield, '%')}</td>
                    </tr>
                  ) : (
                    <tr key={item.ticker}>
                      <td className="py-2 font-mono">{item.ticker}</td>
                      <td colSpan={COLUMNS.length} className="text-right text-xs text-ink-muted">Sin dato: {item.reason}</td>
                      <td className="text-right tabular-nums">{show(item.dividend_yield, '%')}</td>
                    </tr>
                  ),
                )}
                <tr className="text-ink-secondary">
                  <td className="py-2 text-xs">Mediana S&amp;P 100</td>
                  {COLUMNS.map((column) => (
                    <td key={column.key} className="text-right tabular-nums">{show(data.medians[column.key], column.suffix)}</td>
                  ))}
                  <td className="text-right tabular-nums">{show(data.medians.dividend_yield, '%')}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <dl className="grid gap-1 text-xs text-ink-secondary sm:grid-cols-2">
            {COLUMNS.map((column) => (
              <div key={column.key}>
                <dt className="inline font-medium text-ink">{column.label}: </dt>
                <dd className="inline">{column.hint}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-ink-muted">{data.note} {data.dividend_note}</p>
        </div>
      ) : null}
    </Panel>
  );
}
