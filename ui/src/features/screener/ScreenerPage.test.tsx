import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { frameConfig } from '../../test/tradingViewFrame.ts';
import { ScreenerPage } from './ScreenerPage.tsx';

it('searches the chosen market and says whose ratings are shown', async () => {
  const user = userEvent.setup();
  render(<ScreenerPage />);
  expect(frameConfig(screen.getByTitle('Buscador de acciones: EE. UU.'))).toMatchObject({ market: 'america' });
  expect(screen.getByText(/no son las señales de Faro ni una recomendación/)).toBeInTheDocument();

  await user.click(screen.getByRole('tab', { name: 'México' }));
  expect(frameConfig(screen.getByTitle('Buscador de acciones: México'))).toMatchObject({ market: 'mexico' });
});
