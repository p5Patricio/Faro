import { useState } from 'react';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { HeatmapDashboard } from './HeatmapDashboard.tsx';
import { TradingViewHeatmap } from './TradingViewHeatmap.tsx';

type Source = 'tradingview' | 'faro';

const SOURCES: SegmentOption<Source>[] = [
  { value: 'tradingview', label: 'TradingView' },
  { value: 'faro', label: 'Datos de Faro' },
];

/** The TradingView map, or the map and table drawn with the prices Faro stores (they work offline). */
export function HeatmapPage() {
  const [source, setSource] = useState<Source>('tradingview');
  return (
    <div className="space-y-3">
      <SegmentedControl label="Fuente del mapa" idPrefix="heatmap-source" value={source} onChange={setSource} options={SOURCES} className="w-fit" />
      <div role="tabpanel" id={`heatmap-source-panel-${source}`} aria-labelledby={`heatmap-source-tab-${source}`}>
        {source === 'tradingview' ? <TradingViewHeatmap /> : <HeatmapDashboard />}
      </div>
    </div>
  );
}
