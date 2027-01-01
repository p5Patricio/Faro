import { IconCalendarEvent } from '@tabler/icons-react';
import { TradingViewFrame } from '../../components/TradingViewFrame.tsx';
import { Panel } from '../../components/ui/Panel.tsx';

/** Upcoming economic releases for the two countries that move the user's money. */
export function EconomicCalendarPanel() {
  return (
    <Panel
      title="Calendario económico"
      icon={<IconCalendarEvent aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
      bodyClassName="space-y-3"
    >
      <p className="text-sm text-ink-secondary">
        Próximos datos de México y Estados Unidos de importancia media y alta. Los nombres de los eventos están en inglés.
      </p>
      <TradingViewFrame
        widget="events"
        title="Calendario económico de México y Estados Unidos"
        // Importance: -1 low, 0 medium, 1 high.
        settings={{ countryFilter: 'mx,us', importanceFilter: '0,1' }}
        className="h-[480px]"
      />
    </Panel>
  );
}
