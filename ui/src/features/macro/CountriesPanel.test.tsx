import { screen, within } from '@testing-library/react';
import axios from 'axios';
import { expect, it, vi } from 'vitest';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { CountriesPanel } from './CountriesPanel.tsx';

vi.mock('axios', { spy: true });

it('shows each country with its funds, and a missing figure as missing and not as zero', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: {
    year: 2025, editions: ['World Economic Outlook (October 2026)'],
    countries: [{ code: 'MEX', name: 'México', etfs: ['EWW', 'NAFTRACISHRS.MX'], gdp_usd_bn: 1835.04, gdp_per_person_usd: 13759, growth_pct: 0, inflation_pct: 3.8, debt_pct_gdp: 61.7, unemployment_pct: null, population_m: 133.4 }],
  } });
  renderWithQuery(<CountriesPanel />);
  const row = within(await screen.findByRole('row', { name: /México/ }));
  expect(row.getByText('0.0%')).toBeInTheDocument();
  expect(row.getAllByText('Sin dato')).toHaveLength(1);
  expect(row.getByText('EWW, NAFTRAC')).toBeInTheDocument();
  expect(screen.getByText(/October 2026/)).toBeInTheDocument();
  expect(screen.getByText(/No hay calificación/)).toBeInTheDocument();
});

it('says there is no data yet when no country comes back', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: {} });
  renderWithQuery(<CountriesPanel />);
  expect(await screen.findByText('Aún no hay datos por país')).toBeInTheDocument();
});
