import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BODY, FIELD, HEAD, LABEL, formatDay } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { getEtfGuide, type EtfFund, type EtfGuide } from './api.ts';

const HOLDS: Record<EtfFund['holds'], string> = {
  acciones: 'Acciones', bonos: 'Bonos', metal: 'Metal físico', futuros: 'Futuros',
};
const DOMICILE: Record<EtfFund['domicile'], string> = { US: 'Estados Unidos', MX: 'México' };
const LINK = 'rounded text-cobalt underline underline-offset-2 focus-ring';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function mexico(fund: EtfFund, days: number) {
  if (fund.mx_days === null) return 'Cotiza en la BMV';
  return fund.mx_days === 0 ? 'Sin operaciones registradas' : `${fund.mx_days} de ${days} días`;
}

function Funds({ guide }: { guide: EtfGuide }) {
  const id = useId();
  const [category, setCategory] = useState('');
  const [text, setText] = useState('');
  const wanted = plain(text.trim());
  const funds = guide.funds.filter((fund) =>
    (!category || fund.category === category) && plain(`${fund.ticker} ${fund.name} ${fund.index}`).includes(wanted));
  const window = guide.mx_window;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-category`} className={LABEL}>Categoría</label>
          <select id={`${id}-category`} value={category} onChange={(e) => setCategory(e.target.value)} className={FIELD}>
            <option value="">Todas</option>
            {guide.categories.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-text`} className={LABEL}>Buscar por clave, nombre o índice</label>
          <input id={`${id}-text`} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
        </div>
      </div>
      {funds.some((fund) => fund.holds === 'futuros') ? (
        <p role="note" className="rounded-lg border border-hairline bg-surface p-3 text-sm text-ink-secondary">
          <strong className="font-semibold text-ink">Fondos de futuros:</strong> no guardan la materia prima. Compran contratos que vencen
          y los cambian por otros; ese cambio puede costar, así que a largo plazo pueden alejarse mucho del precio que siguen.
        </p>
      ) : null}
      <p role="status" className="text-xs text-ink-muted">{funds.length} de {guide.funds.length} fondos, del más barato al más caro en cada categoría.</p>
      {funds.length === 0 ? (
        <p className="text-sm text-ink-secondary">Ningún fondo coincide. Prueba con otra categoría o borra la búsqueda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-sm">
            <caption className="sr-only">Guía de ETFs</caption>
            <thead className={HEAD}>
              <tr>
                <th scope="col">Fondo</th><th scope="col">Qué sigue</th><th scope="col">Comisión anual</th>
                <th scope="col">Qué contiene</th><th scope="col">País del fondo</th><th scope="col">Se opera en México</th>
              </tr>
            </thead>
            <tbody className={BODY}>
              {funds.map((fund) => (
                <tr key={fund.ticker}>
                  <th scope="row" className="py-2 pr-4 text-left">
                    <span className="font-medium text-ink">{fund.ticker}</span>
                    <span className="block text-xs font-normal text-ink-muted">{fund.name}</span>
                  </th>
                  <td>{fund.index}</td>
                  <td className="tabular-nums">
                    <a href={fund.source} target="_blank" rel="noreferrer" className={LINK} aria-label={`${fund.expense_pct}%, fuente de la comisión de ${fund.ticker}`}>
                      {fund.expense_pct}%
                    </a>
                    {fund.fee_note ? <span className="block max-w-56 text-xs text-ink-muted">{fund.fee_note}</span> : null}
                  </td>
                  <td>{HOLDS[fund.holds]}</td>
                  <td>{DOMICILE[fund.domicile]}</td>
                  <td className="tabular-nums">{mexico(fund, window.trading_days)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-ink-muted">
        Comisiones consultadas el {formatDay(guide.verified_on)}; pueden cambiar, así que revisa la fuente antes de comprar. «Se opera en
        México» cuenta los días con compraventas del {formatDay(window.from)} al {formatDay(window.to)}, según {window.source}: con pocos
        días es más difícil vender a buen precio.
      </p>
    </div>
  );
}

/** What each catalog ETF follows, costs and holds. Reference data: it never says which one to buy. */
export function EtfGuidePage() {
  const guide = useQuery({ queryKey: queryKeys.etfGuide(), queryFn: getEtfGuide });
  if (guide.isLoading) return <SkeletonLines rows={6} />;
  if (guide.error || !guide.data) {
    return <EmptyState variant="error" title="No se pudo cargar la guía de ETFs" hint={apiErrorDetail(guide.error, 'Intenta de nuevo más tarde.')} />;
  }
  const estate = guide.data.estate_tax;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">Qué sigue cada fondo, cuánto cobra y qué tan fácil es operarlo en México. Es información, no una recomendación.</p>
      <Panel title="Guía de ETFs"><Funds guide={guide.data} /></Panel>
      <Panel title="Para preguntarle a tu contador">
        <p className="text-sm text-ink-secondary">
          Estados Unidos puede cobrar un impuesto sucesorio a quien no vive ahí. El IRS pide una declaración cuando los bienes situados en
          ese país valen más de {estate.threshold_usd.toLocaleString('es-MX')} USD al fallecer, y las acciones de empresas estadounidenses
          cuentan. Pregunta si te aplica con fondos de Estados Unidos, también si los compras desde México.{' '}
          <a href={estate.source} target="_blank" rel="noreferrer" className={LINK}>Página del IRS</a>, consultada el {formatDay(estate.checked_on)}.
        </p>
      </Panel>
    </div>
  );
}
