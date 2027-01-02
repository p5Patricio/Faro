import { Suspense, lazy, useState } from 'react';
import { IconChartBar, IconCoin } from '@tabler/icons-react';
import type { PricePoint } from '../../../components/FinancialChart';
import { TradingViewFrame } from '../../../components/TradingViewFrame.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import { SegmentedControl, type SegmentOption } from '../../../components/ui/SegmentedControl.tsx';
import { formatBarDay } from '../../../lib/barDay.ts';
import { formatCurrency } from '../format.ts';
import { tradingViewSymbol } from '../tradingViewSymbol.ts';
import type { Signal } from '../types.ts';
import { ChartLoadingState, MetricLabel } from './MarketPrimitives.tsx';

const FinancialChart = lazy(() =>
  import('../../../components/FinancialChart').then((module) => ({ default: module.FinancialChart })),
);

type ChartSource = 'faro' | 'tradingview';

const CHART_SOURCES: SegmentOption<ChartSource>[] = [
  { value: 'faro', label: 'Faro' },
  { value: 'tradingview', label: 'TradingView' },
];

function PriceSnapshot({ prices }: { prices: PricePoint[] }) {
  const latest = prices[0];
  if (!latest) {
    return <span className="text-sm text-ink-muted">Sin precio</span>;
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-hairline/70 bg-inset px-3 py-2">
      <IconCoin aria-hidden="true" size={16} stroke={1.75} className="text-beam" />
      <span className="text-xs text-ink-muted">
        <MetricLabel term="lastClose" />
      </span>
      <span className="text-sm font-medium tabular-nums text-ink">
        {formatCurrency(Number(latest.close))}
      </span>
    </div>
  );
}

export function PricePanel({
  prices,
  ticker,
  signals,
  error,
  onRetry,
}: {
  prices: PricePoint[];
  ticker: string;
  signals: { timestamp?: string; action: Signal }[];
  error?: string;
  onRetry: () => void;
}) {
  const [source, setSource] = useState<ChartSource>('faro');
  const latest = prices[0];
  const oldest = prices[prices.length - 1];
  const asOf = latest?.timestamp ? formatBarDay(latest.timestamp) : null;

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-ink">Precio</h2>
          <p className="text-xs text-ink-secondary">
            Evolución histórica de precios y señales del modelo (informativo).
          </p>
          {asOf ? <p className="mt-0.5 text-xs text-ink-muted">Último cierre {asOf}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ticker ? (
            <SegmentedControl label="Gráfica" idPrefix="price-chart" value={source} onChange={setSource} options={CHART_SOURCES} className="w-fit" />
          ) : null}
          <PriceSnapshot prices={prices} />
        </div>
      </div>
      <div role="tabpanel" id={`price-chart-panel-${source}`} aria-labelledby={ticker ? `price-chart-tab-${source}` : undefined}>
        {source === 'tradingview' && ticker ? (
          <div className="space-y-2">
            <TradingViewFrame
              widget="advanced-chart"
              title={`Gráfica de ${ticker} en TradingView`}
              symbol={tradingViewSymbol(ticker)}
              settings={{ interval: 'D', timezone: 'America/Mexico_City', allow_symbol_change: false }}
              className="h-[560px]"
            />
            <p className="text-xs text-ink-muted">
              Trae indicadores y otros periodos, pero no las señales de Faro. Sus precios pueden diferir un poco de los de Faro.
            </p>
          </div>
        ) : prices.length > 0 ? (
          <>
            <p className="sr-only">
              Gráfico de precio de {ticker || 'el activo'}
              {oldest?.timestamp && latest?.timestamp
                ? `, del ${formatBarDay(oldest.timestamp)} al ${formatBarDay(latest.timestamp)}`
                : ''}
              {latest ? `. Último cierre ${formatCurrency(Number(latest.close))}.` : '.'}
            </p>
            <Suspense fallback={<ChartLoadingState height={420} />}>
              <FinancialChart data={prices} signals={signals} />
            </Suspense>
          </>
        ) : error ? (
          <MissingData
            reason={error}
            hint="Vuelve a intentarlo cuando el servicio esté disponible."
            onRetry={onRetry}
            className="min-h-[420px] justify-center"
          />
        ) : (
          <EmptyState
            icon={<IconChartBar aria-hidden="true" size={24} stroke={1.75} />}
            title="Aún no hay historial de precios"
            hint="Los precios de este activo se descargan automáticamente cada día a las 06:20."
            className="min-h-[420px] justify-center"
          />
        )}
      </div>
    </section>
  );
}
