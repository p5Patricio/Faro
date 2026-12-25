import { screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { SPACE_STORAGE_KEY } from '../finance/space.ts';
import { HomePage } from './HomePage.tsx';

vi.mock('axios');

const bill = (id: string, name: string, due: string, cents: number, status: string | null = null) => ({
  id, name, amount_cents: cents, currency: 'MXN', frequency: 'monthly', anchor_due_date: due, reminder_days_before: 3,
  is_active: true, category_id: null, account_id: null, next_due_date: due, next_status: status,
});

function fixtures(): Record<string, unknown> {
  return {
    '/finance/spaces': [{ slug: 'personal', name: 'Mis finanzas' }, { slug: 'familia', name: 'Mis papás' }],
    '/finance/summary': {
      month: '2026-12',
      monthly_summary: { data_sufficient: true, income_cents: 5000000, expense_cents: 3000000, uncategorized_count: 2 },
      category_breakdown: [{ category_id: 'c1', category_name: 'Comida', slug: 'comida', emoji: null, bucket: 'necesidad', actual_cents: 3000000, budget_cents: null }],
    },
    '/finance/trend': { months: [{ month: '2026-11', income_cents: 4000000, expense_cents: 2000000 }, { month: '2026-12', income_cents: 5000000, expense_cents: 3000000 }] },
    '/finance/recurring-bills': [
      bill('b1', 'Renta', '2026-12-20', 800000),
      bill('b2', 'Internet', '2026-12-22', 50000),
      bill('b3', 'Gas', '2026-12-22', 30000, 'paid'),
      bill('b4', 'Seguro', '2027-01-15', 120000),
    ],
    '/investments/positions': { positions: [{ account_id: 'a', account_name: null, symbol: 'SPY', instrument_type: 'etf', quantity: '1', cost_basis_mxn_cents: 900000, average_cost_mxn_cents: null }] },
    '/dashboard/signals': { as_of: '', data_sufficient: true, reason: null, promising: [{ ticker: 'MSFT', name: 'Microsoft', asset_class: 'equity', signal: 'BUY', confidence: 0.8, expected_return: null, predicted_at: null }], discard: [], crypto: [], revoked: [{ ticker: 'INTC', name: 'Intel', calls: 6, mean_excess_pct: -1.5 }] },
    '/news': { as_of: '', data_sufficient: true, reason: null, configured: true, sentiment_summary: {}, items: [{ ticker: 'MSFT', headline: 'Resultados superan expectativas', source: null, url: null, published_at: null, sentiment_score: 1, sentiment_label: 'positive' }] },
  };
}

function mockEndpoints(overrides: Record<string, unknown> = {}) {
  const data = { ...fixtures(), ...overrides };
  vi.mocked(axios.get).mockImplementation((url: string) => {
    const key = Object.keys(data).find((path) => url.endsWith(path));
    if (!key) return Promise.reject(new Error(`Unexpected URL: ${url}`));
    return data[key] instanceof Error ? Promise.reject(data[key]) : Promise.resolve({ data: data[key] });
  });
}

const renderHome = () => renderWithQuery(<MemoryRouter><HomePage /></MemoryRouter>);

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 19, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the market value of the investments when there is one, otherwise their cost', async () => {
    const { positions } = fixtures()['/investments/positions'] as { positions: unknown[] };
    const valuation = { value_mxn_cents: 990000, cost_mxn_cents: 900000, gain_mxn_cents: 90000, gain_pct: 10, as_of: '2026-12-18', valued_count: 1, total_count: 1 };
    mockEndpoints({ '/investments/positions': { positions, valuation } });
    renderHome();
    expect(await screen.findByText(/\+\$900\.00 \(\+10\.0%\)/)).toBeInTheDocument();
    expect(screen.queryByText(/invertido \(costo\)/)).not.toBeInTheDocument();
  });

  it('shows the AI briefing and news digest from public data', async () => {
    const output = (payload: unknown) => ({ data_sufficient: true, reason: null, model: 'gemini-x', generated_at: null, as_of: null, payload });
    mockEndpoints({
      '/ai/daily-analysis': output({ headline_es: 'Mercado mixto', briefing_es: 'Las tasas pesan.', promising: [], discard: [],
        macro_view_es: '', watch_list: [{ ticker: 'MSFT', why_es: 'Reporta el jueves.' }], disclaimer_es: 'No es asesoría de inversión.' }),
      '/ai/news-digest': output({ summary_es: 'Fusiones en telecom.', themes: [{ title_es: 'Telecom', tickers: [], sentiment: 'mixed' }], notable: [],
        overall_sentiment: 'negative', sectors: [{ sector_es: 'Telecomunicaciones', sentiment: 'mixed', note_es: 'Podría bajar la competencia.', headline: 'Two carriers agree to merge', tickers: [] }] }),
      '/ai/scorecard': {
        horizon_days: 5, analyses: 4, pending: 2, note: 'Marcador informativo.',
        promising: { evaluated: 4, hits: 3, hit_rate: 75, avg_return_pct: 1.2, avg_excess_pct: 0.5 },
        discard: { evaluated: 0, hits: 0, hit_rate: null, avg_return_pct: null, avg_excess_pct: null },
      },
    });
    renderHome();
    const panel = (await screen.findByText('Lo que dice la IA hoy')).closest('section')!;
    expect(await within(panel).findByText('Mercado mixto')).toBeInTheDocument();
    expect(within(panel).getByText('Reporta el jueves.', { exact: false })).toBeInTheDocument();
    expect(within(panel).getByText('Fusiones en telecom.')).toBeInTheDocument();
    expect(within(panel).getByText('Telecom')).toBeInTheDocument();
    expect(within(panel).getByText('Negativo')).toBeInTheDocument();
    expect(within(panel).getByText('Podría bajar la competencia.')).toBeInTheDocument();
    expect(within(panel).getByText('Titular: Two carriers agree to merge')).toBeInTheDocument();
    expect(within(panel).getByText('No es asesoría de inversión.')).toBeInTheDocument();
    expect(await within(panel).findByText('Prometedoras: 3 de 4 acertadas, +0.5 % vs S&P 500 (2 por calificar)')).toBeInTheDocument();
  });

  it('explains why the AI panel is empty', async () => {
    const empty = { data_sufficient: false, reason: 'Gemini no está configurado.', model: null, generated_at: null, as_of: null, payload: null };
    mockEndpoints({ '/ai/daily-analysis': empty, '/ai/news-digest': empty });
    renderHome();
    expect(await screen.findByText('Gemini no está configurado.')).toBeInTheDocument();
  });

  it('computes the tiles from the month summary, trend and bills', async () => {
    mockEndpoints();
    renderHome();
    const left = screen.getByRole('region', { name: 'Te queda este mes' });
    await waitFor(() => expect(within(left).getByText('$20,000.00')).toBeInTheDocument());
    expect(within(left).getByText('de $50,000.00 que entraron')).toBeInTheDocument();
    const spent = screen.getByRole('region', { name: 'Salió en diciembre' });
    expect(await within(spent).findByText(/50% vs mes anterior/)).toBeInTheDocument();
    const due = screen.getByRole('region', { name: 'Por pagar esta semana' });
    expect(await within(due).findByText('$8,500.00')).toBeInTheDocument();
    expect(within(due).getByText(/Sigue: Renta/)).toBeInTheDocument();
  });

  it('shows monthly spending in the ribbon with the change against the previous month', async () => {
    renderHome();
    const ribbon = await screen.findByRole('slider', { name: 'Gasto mes a mes' });
    expect(ribbon).toHaveAttribute('aria-valuetext', expect.stringContaining('dic 26'));
    expect(screen.getByTitle('50.0% respecto al punto anterior')).toBeInTheDocument();
  });

  it('summarizes what needs attention and greets by time of day', async () => {
    mockEndpoints();
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: 'Buenos días' })).toBeInTheDocument();
    expect(await screen.findByText(/2 pagos vencen esta semana/)).toBeInTheDocument();
  });

  it('says everything is fine when no bill is due', async () => {
    mockEndpoints({ '/finance/recurring-bills': [] });
    renderHome();
    expect(await screen.findByText(/Todo en orden/)).toBeInTheDocument();
  });

  it('links the register button to the new Dinero url', () => {
    mockEndpoints();
    renderHome();
    expect(screen.getByRole('link', { name: 'Registrar gasto' })).toHaveAttribute('href', '/dinero?registrar=1');
  });

  it('keeps the page alive when one endpoint fails', async () => {
    mockEndpoints({ '/news': new Error('boom') });
    renderHome();
    expect(await screen.findByText('No se pudieron cargar las noticias.')).toBeInTheDocument();
    expect(await screen.findByText('Microsoft')).toBeInTheDocument();
    expect(await screen.findByText('$20,000.00')).toBeInTheDocument();
  });

  it('refetches the finance data for the selected space', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'familia');
    mockEndpoints();
    renderHome();
    await waitFor(() => {
      const calls = vi.mocked(axios.get).mock.calls.filter(([url]) => String(url).endsWith('/finance/summary'));
      expect(calls.some(([, config]) => (config as { params: { space: string } }).params.space === 'familia')).toBe(true);
    });
  });
  it('falls back to the latest month with movements when the current month is empty', async () => {
    mockEndpoints({
      '/finance/trend': { months: [{ month: '2026-11', income_cents: 4000000, expense_cents: 2000000 }, { month: '2026-12', income_cents: 0, expense_cents: 0 }] },
    });
    renderHome();

    expect(await screen.findByRole('region', { name: 'Te quedó en noviembre' })).toBeInTheDocument();
    expect(screen.getByText(/Diciembre aún no tiene movimientos; te muestro noviembre/)).toBeInTheDocument();
    await waitFor(() =>
      expect(vi.mocked(axios.get)).toHaveBeenCalledWith(
        expect.stringContaining('/finance/summary'),
        expect.objectContaining({ params: expect.objectContaining({ month: '2026-11' }) }),
      ),
    );
  });
  it('says which signals are hidden for not beating the index', async () => {
    mockEndpoints();
    renderHome();

    expect(await screen.findByText('1 señal oculta por no superar al S&P 500')).toBeInTheDocument();
    expect(screen.getByText(/INTC: -1.5 puntos contra el índice en 6 señales/)).toBeInTheDocument();
  });
  it('shows signals and news only in the personal space', async () => {
    window.localStorage.setItem(SPACE_STORAGE_KEY, 'familia');
    mockEndpoints();
    renderHome();

    expect(await screen.findByRole('region', { name: 'Te queda este mes' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Señales de hoy')).not.toBeInTheDocument());
    expect(screen.queryByText('Noticias que importan')).not.toBeInTheDocument();
  });
});
