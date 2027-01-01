import { useState } from 'react';
import { IconLayoutGrid } from '@tabler/icons-react';
import { TradingViewFrame } from '../../components/TradingViewFrame.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';

type Market = 'us' | 'mx' | 'ca' | 'etf' | 'crypto';

const STOCKS = { grouping: 'sector', blockSize: 'market_cap_basic', blockColor: 'change' };

// TradingView shows the S&P 500, with no warning, for a `dataSource` its widgets
// may not serve. That includes the BMV ones (AllMX, BMVME): Mexico has to be BIVA.
const MARKETS = {
  us: { tab: 'EE. UU.', name: 'S&P 500', widget: 'stock-heatmap', settings: { ...STOCKS, dataSource: 'SPX500' } },
  mx: { tab: 'México', name: 'México (FTSE BIVA)', widget: 'stock-heatmap', settings: { ...STOCKS, dataSource: 'FTBIVA' } },
  ca: { tab: 'Canadá', name: 'Canadá (TSX)', widget: 'stock-heatmap', settings: { ...STOCKS, dataSource: 'TSX' } },
  etf: {
    tab: 'ETFs',
    name: 'ETFs de EE. UU.',
    widget: 'etf-heatmap',
    settings: { dataSource: 'AllUSEtf', grouping: 'asset_class', blockSize: 'volume', blockColor: 'change' },
  },
  crypto: {
    tab: 'Cripto',
    name: 'Criptomonedas',
    widget: 'crypto-coins-heatmap',
    settings: { dataSource: 'Crypto', blockSize: 'market_cap_calc', blockColor: '24h_close_change|5' },
  },
} as const;

const MARKET_OPTIONS = (Object.keys(MARKETS) as Market[]).map(
  (value): SegmentOption<Market> => ({ value, label: MARKETS[value].tab }),
);

export function TradingViewHeatmap() {
  const [market, setMarket] = useState<Market>('us');
  const { name, widget, settings } = MARKETS[market];
  return (
    <Panel
      title={`Mapa de mercado: ${name}`}
      icon={<IconLayoutGrid aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      bodyClassName="space-y-3"
    >
      <SegmentedControl label="Mercado" value={market} onChange={setMarket} options={MARKET_OPTIONS} className="w-full sm:w-fit" />
      <TradingViewFrame
        widget={widget}
        title={`Mapa de calor: ${name}`}
        settings={{ ...settings, hasTopBar: true, isZoomEnabled: true, hasSymbolTooltip: true }}
        className="h-[520px] lg:h-[min(78vh,880px)]"
      />
      {market === 'crypto' ? null : (
        <p className="text-xs text-ink-muted">Los precios de la bolsa llegan con retraso, de unos 15 minutos en EE. UU.</p>
      )}
    </Panel>
  );
}
