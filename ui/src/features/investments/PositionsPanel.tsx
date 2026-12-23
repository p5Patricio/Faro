import type { ReactNode } from 'react';
import { IconAlertTriangle, IconBriefcase } from '@tabler/icons-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { MissingValue } from '../../components/ui/MissingData.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { InfoLabel } from '../../components/ui/Tooltip.tsx';
import { cn } from '../../lib/cn.ts';
import { formatCents, formatShortDate } from '../finance/lib/format.ts';
import { SymbolLabel } from './SymbolLabel.tsx';
import {
  INSTRUMENT_LABELS,
  formatGain,
  formatQuantity,
  gainTone,
  type Position,
  type PositionMarketStatus,
  type Valuation,
} from './api.ts';

const VALUE_HINT =
  'Títulos por el último precio de cierre, en pesos. Los ETF y acciones extranjeras usan su precio en EE. UU. y el dólar del día, así que puede variar un poco contra tu casa de bolsa.';
const GAIN_HINT = 'Valor de hoy menos lo que pagaste. Todavía no la has cobrado: no incluye dividendos ni impuestos.';

const UNVALUED_REASON: Record<Exclude<PositionMarketStatus, 'valued'>, string> = {
  no_price: 'Sin precio reciente',
  split_pending: 'Revisa el split',
  price_mismatch: 'El precio no cuadra con tu compra',
};

function Figure({ label, children, tone }: { label: ReactNode; children: ReactNode; tone?: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className={cn('text-2xl font-semibold tabular-nums text-ink', tone)}>{children}</dd>
    </div>
  );
}

function ValuationSummary({ valuation }: { valuation: Valuation }) {
  const { value_mxn_cents: value, gain_mxn_cents: gain } = valuation;
  if (value === null || gain === null) return null;
  const missing = valuation.total_count - valuation.valued_count;
  return (
    <div className="mb-4 space-y-2">
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <Figure label="Valen hoy">{formatCents(value)}</Figure>
        <Figure label="Te costaron">{formatCents(valuation.cost_mxn_cents)}</Figure>
        <Figure label="Ganancia o pérdida" tone={gainTone(gain)}>{formatGain(gain, valuation.gain_pct)}</Figure>
      </dl>
      <p className="text-xs text-ink-muted">
        {valuation.as_of ? `Precios al ${formatShortDate(valuation.as_of)}. ` : ''}
        {missing > 0 ? `Suma ${valuation.valued_count} de ${valuation.total_count} posiciones; las demás no tienen un valor confiable todavía.` : ''}
      </p>
    </div>
  );
}

function SplitNotice({ position, onRecord }: { position: Position; onRecord: (position: Position) => void }) {
  const factor = position.market?.suggested_split_factor;
  return (
    <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-warning/40 bg-status-warning/10 px-3.5 py-2.5 text-sm text-ink">
      <p className="flex min-w-0 flex-1 items-start gap-2">
        <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0" />
        <span>
          Parece que falta registrar un split de {position.symbol} (factor {factor}). Tienes {formatQuantity(position.quantity)} títulos
          anotados; confirma en tu casa de bolsa cuántos tienes hoy y la fecha del split.
        </span>
      </p>
      <button
        type="button"
        onClick={() => onRecord(position)}
        className="focus-ring touch-target rounded-lg border border-hairline bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:border-cobalt"
      >
        Registrar split
      </button>
    </div>
  );
}

export function PositionsPanel({
  positions,
  valuation,
  primaryAction,
  onRecordSplit,
}: {
  positions: Position[];
  valuation: Valuation | null;
  primaryAction: ReactNode;
  onRecordSplit: (position: Position) => void;
}) {
  return (
    <Panel title="Posiciones">
      {positions.length === 0 ? (
        <EmptyState
          icon={<IconBriefcase aria-hidden="true" size={24} stroke={1.75} />}
          title="Aún no hay posiciones"
          hint="Registra tu primera compra para ver cuánto valen tus inversiones y cuánto llevas ganado."
          action={primaryAction}
        />
      ) : (
        <>
          {valuation ? <ValuationSummary valuation={valuation} /> : null}
          {positions
            .filter((position) => position.market?.status === 'split_pending')
            .map((position) => (
              <SplitNotice key={`${position.account_id}-${position.symbol}`} position={position} onRecord={onRecordSplit} />
            ))}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Posiciones con su costo, valor de hoy y ganancia en pesos</caption>
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Emisora</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Títulos</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    <InfoLabel
                      label="Costo promedio"
                      hint="Precio promedio pagado por cada título en esta cuenta, sumando comisiones e IVA en pesos."
                    />
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Costo total</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium"><InfoLabel label="Valor hoy" hint={VALUE_HINT} /></th>
                  <th scope="col" className="py-2 text-right font-medium"><InfoLabel label="Ganancia" hint={GAIN_HINT} /></th>
                </tr>
              </thead>
              <tbody>
                {positions.map((position) => {
                  const market = position.market;
                  const gain = market?.gain_mxn_cents ?? null;
                  return (
                    <tr key={`${position.account_id}-${position.symbol}`} className="border-t border-hairline/50">
                      <td className="py-2 pr-3">
                        <span className="font-medium text-ink"><SymbolLabel symbol={position.symbol} /></span>
                        <span className="block text-xs text-ink-muted">
                          {INSTRUMENT_LABELS[position.instrument_type]}
                          {position.account_name ? ` · ${position.account_name}` : ''}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatQuantity(position.quantity)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {position.average_cost_mxn_cents === null
                          ? <MissingValue />
                          : formatCents(Math.round(Number(position.average_cost_mxn_cents)))}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatCents(position.cost_basis_mxn_cents)}</td>
                      {market?.status === 'valued' && market.value_mxn_cents !== null && gain !== null ? (
                        <>
                          <td className="py-2 pr-3 text-right tabular-nums text-ink">
                            {formatCents(market.value_mxn_cents)}
                            {market.ticker === null && market.price_date ? (
                              <span className="block text-xs text-ink-muted">Tu precio del {formatShortDate(market.price_date)}</span>
                            ) : null}
                          </td>
                          <td className={cn('py-2 text-right tabular-nums', gainTone(gain))}>{formatGain(gain, market.gain_pct)}</td>
                        </>
                      ) : (
                        <td colSpan={2} className="py-2 text-right text-xs text-ink-muted">
                          {UNVALUED_REASON[market && market.status !== 'valued' ? market.status : 'no_price']}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}
