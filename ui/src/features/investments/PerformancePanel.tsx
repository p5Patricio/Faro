import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { MissingData } from '../../components/ui/MissingData.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { formatDay, money, percent } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { INSTRUMENT_LABELS, getPerformance, type InstrumentType, type Performance, type PerformanceResponse, type Share } from './api.ts';

const INDEX_NAMES: Record<string, string> = { '^GSPC': 'S&P 500', '^MXX': 'IPC' };
const CURRENCY_NAMES: Record<string, string> = { MXN: 'Pesos', USD: 'Dólares' };
const yearly = (value: number | null) => (value === null ? '' : ` (${percent(value)} al año)`);

function Comparison({ data }: { data: Performance }) {
  if (data.value_mxn_cents === null || data.gain_mxn_cents === null || !data.since) {
    return <MissingData reason="Hace falta al menos una posición con precio para calcular el rendimiento." />;
  }
  return (
    <div className="space-y-3 text-sm text-ink">
      <p className="text-xl font-semibold">
        {data.gain_mxn_cents >= 0 ? 'Llevas ganado' : 'Llevas perdido'} {money(Math.abs(data.gain_mxn_cents))}
        {yearly(data.annual_return_pct)}
      </p>
      <p className="text-ink-secondary">Desde el {formatDay(data.since)}, con ventas, dividendos y comisiones incluidos.</p>
      <ul className="space-y-1">
        {data.benchmarks.map((row) => (
          <li key={row.ticker}>
            {INDEX_NAMES[row.ticker] ?? row.ticker}:{' '}
            {row.value_mxn_cents === null || row.difference_mxn_cents === null
              ? 'sin datos suficientes para comparar.'
              : `con el mismo dinero tendrías ${money(row.value_mxn_cents)}${yearly(row.annual_return_pct)}, ${money(Math.abs(row.difference_mxn_cents))} ${row.difference_mxn_cents >= 0 ? 'menos' : 'más'} que hoy.`}
          </li>
        ))}
      </ul>
      {data.excluded_symbols.length > 0 ? (
        <p className="text-ink-secondary">No se cuentan porque aún no tienen un valor confiable: {data.excluded_symbols.join(', ')}.</p>
      ) : null}
      <p className="text-xs text-ink-muted">
        Los índices no incluyen dividendos.
        {data.annual_return_pct === null ? ' El rendimiento anual aparece cuando cumplas un año invirtiendo.' : ''}
      </p>
    </div>
  );
}

function Shares({ title, rows, label }: { title: string; rows: Share[]; label: (key: string) => string }) {
  return (
    <section aria-label={title}>
      <h3 className="text-xs font-medium text-ink-muted">{title}</h3>
      <ul className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.key} className="text-sm text-ink">
            <span className="flex justify-between gap-3"><span>{label(row.key)}</span><span className="tabular-nums">{row.pct}%</span></span>
            <span aria-hidden="true" className="mt-1 block h-1.5 rounded bg-inset">
              <span className="block h-1.5 rounded bg-cobalt" style={{ width: `${row.pct}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PART_NAMES = { indizada: 'Parte indizada', patrimonial: 'Parte patrimonial', fuera: 'Fuera de tu plan' };
const NO_PART: Record<keyof typeof PART_NAMES, string> = {
  indizada: 'Aún no tienes compras con precio en esta parte.',
  patrimonial: 'Aún no tienes compras con precio en esta parte.',
  fuera: 'Lo que tienes fuera de tu plan aún no tiene un precio confiable.',
};

function Parts({ parts }: { parts: PerformanceResponse['parts'] }) {
  if (!parts) {
    return <p className="text-sm text-ink-secondary">Guarda tu plan de inversión más abajo para medir por separado la parte indizada y la patrimonial.</p>;
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        {parts.map((part) => (
          <section key={part.key} aria-label={PART_NAMES[part.key]} className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">{PART_NAMES[part.key]}</h3>
            {part.value_mxn_cents === null
              ? <p className="text-sm text-ink-secondary">{NO_PART[part.key]}</p>
              : <Comparison data={part} />}
          </section>
        ))}
      </div>
      <p className="text-sm text-ink-secondary">
        Pocos meses dicen poco: una racha buena o mala puede ser suerte. Antes de comprar una empresa,{' '}
        <Link to="/mercados/diario" className="rounded text-cobalt underline underline-offset-2 focus-ring">escribe tu tesis en el Diario</Link>{' '}
        para comparar después lo que pensabas con lo que pasó.
      </p>
    </div>
  );
}

/** How the real portfolio did against the indexes, and where the money sits today. */
export function PerformancePanel() {
  const query = useQuery({ queryKey: queryKeys.investments.performance(), queryFn: ({ signal }) => getPerformance(signal) });
  if (query.isPending) return <SkeletonLines rows={3} />;
  if (query.error) {
    return <MissingData reason={apiErrorDetail(query.error, 'No se pudo calcular el rendimiento.')} onRetry={() => void query.refetch()} />;
  }
  const { performance, allocation, parts } = query.data;
  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <Panel title="Rendimiento contra el mercado"><Comparison data={performance} /></Panel>
      {allocation.by_type.length > 0 ? (
        <Panel title="Dónde está tu dinero">
          <div className="grid gap-5 sm:grid-cols-3">
            <Shares title="Por tipo" rows={allocation.by_type} label={(key) => INSTRUMENT_LABELS[key as InstrumentType] ?? key} />
            <Shares title="Por moneda" rows={allocation.by_currency} label={(key) => CURRENCY_NAMES[key] ?? key} />
            <Shares title="Mayores posiciones" rows={allocation.by_symbol.slice(0, 5)} label={(key) => key} />
          </div>
        </Panel>
      ) : null}
      {performance.since ? (
        <div className="xl:col-span-2"><Panel title="¿Le gano al índice?"><Parts parts={parts} /></Panel></div>
      ) : null}
    </div>
  );
}
