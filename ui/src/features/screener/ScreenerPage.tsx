import { useState } from 'react';
import { IconFilterSearch } from '@tabler/icons-react';
import { TradingViewFrame } from '../../components/TradingViewFrame.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';

type Market = 'america' | 'mexico' | 'canada';

const MARKETS: SegmentOption<Market>[] = [
  { value: 'america', label: 'EE. UU.' },
  { value: 'mexico', label: 'México' },
  { value: 'canada', label: 'Canadá' },
];

export function ScreenerPage() {
  const [market, setMarket] = useState<Market>('america');
  const marketName = MARKETS.find((option) => option.value === market)?.label;
  return (
    <Panel
      title="Buscador de acciones"
      icon={<IconFilterSearch aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      bodyClassName="space-y-3"
    >
      <p className="text-sm text-ink-secondary">
        Filtra y ordena acciones por precio, tamaño, dividendos o resultados. Las calificaciones «Compra» y «Venta» son de
        TradingView y salen solo de indicadores técnicos: no son las señales de Faro ni una recomendación.
      </p>
      <SegmentedControl label="Mercado" value={market} onChange={setMarket} options={MARKETS} className="w-full sm:w-fit" />
      <TradingViewFrame
        widget="screener"
        title={`Buscador de acciones: ${marketName}`}
        settings={{ market, defaultScreen: 'most_capitalized', defaultColumn: 'overview', showToolbar: true }}
        className="h-[min(78vh,760px)]"
      />
    </Panel>
  );
}
