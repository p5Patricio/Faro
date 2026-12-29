import { CountriesPanel } from './CountriesPanel.tsx';
import { MacroOverview } from './MacroOverview.tsx';

export function MacroPage() {
  return (
    <div className="space-y-5">
      <MacroOverview />
      <CountriesPanel />
    </div>
  );
}
