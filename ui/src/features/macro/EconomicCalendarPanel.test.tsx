import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { frameConfig } from '../../test/tradingViewFrame.ts';
import { EconomicCalendarPanel } from './EconomicCalendarPanel.tsx';

it('asks for the medium and high importance events of Mexico and the US', () => {
  render(<EconomicCalendarPanel />);
  const frame = screen.getByTitle('Calendario económico de México y Estados Unidos') as HTMLIFrameElement;
  expect(frame.src).toContain('/embed-widget/events/');
  expect(frameConfig(frame)).toMatchObject({ countryFilter: 'mx,us', importanceFilter: '0,1' });
});
