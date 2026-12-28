import { screen } from '@testing-library/react';
import axios from 'axios';
import { axe } from 'vitest-axe';
import { expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../../test/renderWithQuery.tsx';
import { CompanyPanel } from './CompanyPanel.tsx';

vi.mock('axios', { spy: true });

const card = (over = {}) => ({
  available: true, ticker: 'ACME', sector: 'Energy', pe: 12.5, eps: 4, loss: false,
  growth: { pct: 10.4, years: 2, from: '2023-12-31', to: '2025-12-31' }, payback_years: 12.5, payback_years_growing: 7.9,
  roe: 20, debt_to_equity: 0.5, piotroski: 7, dividend_yield: 1,
  income: { value: 100, period_end: '2026-09-30', basis: 'últimos 12 meses' },
  medians: { scope: 'Energy', count: 6, pe: 15 },
  position: { checks: [{ key: 'piotroski', value: 7, reference: 6, ok: true }, { key: 'roe', value: 20, reference: 12, ok: true }], solid: true, cheap: true },
  traits: ['crecimiento'], note: 'Nota', ...over,
});
const show = (data: unknown) => {
  vi.mocked(axios.get).mockResolvedValue({ data });
  return renderWithQuery(<CompanyPanel ticker="ACME" />);
};

it('marks the quadrant and shows the comparisons behind it', async () => {
  const { container } = show(card());
  expect((await screen.findByText('Aquí está ACME')).closest('li')).toHaveTextContent('Números sólidos, precio bajo');
  expect(screen.getByText(/P\/U: 12.5 contra 15/)).toBeInTheDocument();
  expect(screen.getByText(/ROE\): 20% contra 12%/)).toBeInTheDocument();
  expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
});

it('explains losses instead of showing a P/E, and leaves the quadrant empty', async () => {
  show(card({ loss: true, pe: null, eps: null, growth: null, payback_years: null, payback_years_growing: null,
    position: { checks: [], solid: null, cheap: null }, traits: [] }));
  expect(await screen.findByRole('note')).toHaveTextContent('perdió dinero');
  expect(screen.getByText(/con pérdidas no hay P\/U que comparar/)).toBeInTheDocument();
  expect(screen.queryByText('Aquí está ACME')).not.toBeInTheDocument();
});

it('says why there is no card for assets without filings', async () => {
  show({ available: false, ticker: 'ACME', reason: 'Solo hay estados financieros del S&P 100.' });
  expect(await screen.findByText('Solo hay estados financieros del S&P 100.')).toBeInTheDocument();
});
