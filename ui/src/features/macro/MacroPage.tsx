import { CountriesPanel } from './CountriesPanel.tsx';
import { EconomicCalendarPanel } from './EconomicCalendarPanel.tsx';
import { MacroOverview } from './MacroOverview.tsx';

export function MacroPage() {
  return (
    <div className="space-y-5">
      <MacroOverview />
      <EconomicCalendarPanel />
      <CountriesPanel />
    </div>
  );
}
