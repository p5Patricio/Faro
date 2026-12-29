import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import { axe } from 'vitest-axe';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { EtfGuidePage } from './EtfGuidePage.tsx';

vi.mock('axios', { spy: true });

const fund = (ticker: string, category: string, over = {}) => ({
  ticker, name: `Fondo ${ticker}`, category, index: `Índice ${ticker}`, holds: 'acciones', expense_pct: '0.03',
  source: 'https://example.com/fondo', domicile: 'US', mx_days: 62, ...over,
});

beforeEach(() => {
  vi.mocked(axios.get).mockResolvedValue({ data: {
    verified_on: '2026-12-28', mx_window: { from: '2026-09-28', to: '2026-12-28', trading_days: 62, source: 'Yahoo Finance' },
    categories: [{ key: 'pais', label: 'Un solo país' }, { key: 'materias', label: 'Materias primas' }],
    funds: [fund('ZZJ', 'pais', { index: 'MSCI Japón' }), fund('ZZO', 'materias', { holds: 'futuros', mx_days: 0 })],
    estate_tax: { threshold_usd: 60_000, checked_on: '2026-12-28', source: 'https://www.irs.gov/x' },
  } });
});

it('filters by category and text, and warns only when a futures fund is on screen', async () => {
  const { container } = renderWithQuery(<EtfGuidePage />);
  const user = userEvent.setup();
  const oil = within(await screen.findByRole('row', { name: /ZZO/ }));
  expect(oil.getByText('Sin operaciones registradas')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /comisión de ZZJ/ })).toHaveAttribute('href', 'https://example.com/fondo');
  expect(screen.getByRole('note')).toHaveTextContent('Fondos de futuros');
  expect(screen.getByText(/más de 60,000 USD/)).toBeInTheDocument();
  expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);

  await user.selectOptions(screen.getByLabelText('Categoría'), 'pais');
  expect(screen.queryByRole('row', { name: /ZZO/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('note')).not.toBeInTheDocument();

  await user.type(screen.getByLabelText(/Buscar/), 'japon');
  expect(screen.getByRole('row', { name: /ZZJ/ })).toBeInTheDocument();
  await user.type(screen.getByLabelText(/Buscar/), 'x');
  expect(screen.getByText(/Ningún fondo coincide/)).toBeInTheDocument();
});
