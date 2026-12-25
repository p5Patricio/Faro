import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { MemoryRouter } from 'react-router';
import { renderWithQuery } from '../../test/renderWithQuery.tsx';
import { FinanceDashboard } from './FinanceDashboard.tsx';
import { formatCents } from './lib/format.ts';
import type { FinanceSummary } from './types.ts';

vi.mock('axios');

// EXACTLY what `GET /api/finance/summary` returns for a brand-new user with
// nothing logged: the same payload `test_get_summary_degrades_gracefully_with_no_data`
// (tests/test_finance_api.py) asserts, key for key. Keep the two in step -- a
// fixture production never returns tests nothing. Every `*_sufficient` flag is
// derived from data (none is hard-coded true except subscriptions, where "no
// subscriptions" is a true zero), and the income-dependent forecast figures are
// null (unknown), not 0.
const NEW_USER_SUMMARY: FinanceSummary = {
  month: '2026-09',
  monthly_summary: {
    data_sufficient: false,
    income_cents: 0,
    expense_cents: 0,
    spending_cents: 0,
    saved_cents: 0,
    net_cents: 0,
    savings_rate_pct: 0,
    buckets: {
      necesidad: { actual_cents: 0, target_cents: 0 },
      deseo: { actual_cents: 0, target_cents: 0 },
      ahorro_inversion: { actual_cents: 0, target_cents: 0 },
      sin_categoria: { actual_cents: 0 },
    },
    converted_transactions: 0,
    unconverted_transactions: 0,
  },
  category_breakdown: [],
  history: {
    months_used: 0,
    months_considered: 3,
    min_transactions_per_month: 5,
    unconverted_transactions: 0,
  },
  net_worth: {
    data_sufficient: false,
    snapshot_date: null,
    total_assets_cents: null,
    total_liabilities_cents: null,
    net_worth_cents: null,
    liquid_assets_cents: null,
    liquid_items_count: 0,
    unclassified_items_count: 0,
    liquidity_flags_available: true,
  },
  emergency_fund: {
    data_sufficient: false,
    months_covered: null,
    target_min_months: 3,
    target_max_months: 6,
    status: 'below',
  },
  fire_number: { data_sufficient: false, target_cents: 0, progress_pct: null },
  investable_surplus: {
    data_sufficient: false,
    surplus_cents: 0,
    reason: 'building_emergency_fund',
    available_cents: 0,
    shortfall_cents: 0,
    income_cents: 0,
    spending_cents: 0,
    saved_cents: 0,
  },
  subscriptions: {
    data_sufficient: true,
    annual_total_cents: 0,
    monthly_average_cents: 0,
    bills: [],
    unconverted_bills: 0,
  },
  cash_flow_forecast: {
    data_sufficient: false,
    horizon_days: 30,
    income_data_sufficient: false,
    expected_income_cents: null,
    committed_bills_cents: 0,
    overdue_bills_cents: 0,
    overdue_bills_count: 0,
    projected_net_cents: null,
  },
};

// A month with real activity but no history behind it yet: an income, one
// expense per bucket and one with no category, plus a bill that is overdue and
// another committed, with no income history to project from.
const ACTIVE_MONTH_SUMMARY: FinanceSummary = {
  ...NEW_USER_SUMMARY,
  monthly_summary: {
    data_sufficient: true,
    income_cents: 1_000_000,
    expense_cents: 500_000,
    spending_cents: 350_000,
    saved_cents: 150_000,
    net_cents: 650_000,
    savings_rate_pct: 15,
    buckets: {
      necesidad: { actual_cents: 200_000, target_cents: 500_000 },
      deseo: { actual_cents: 100_000, target_cents: 300_000 },
      ahorro_inversion: { actual_cents: 150_000, target_cents: 200_000 },
      sin_categoria: { actual_cents: 50_000 },
    },
    converted_transactions: 5,
    unconverted_transactions: 0,
  },
  category_breakdown: [
    {
      category_id: 'cat-alimentacion',
      category_name: 'Alimentacion',
      slug: 'alimentacion',
      emoji: '🍽',
      bucket: 'necesidad',
      actual_cents: 200_000,
      budget_cents: 300_000,
    },
    {
      category_id: 'cat-entretenimiento',
      category_name: 'Entretenimiento',
      slug: 'entretenimiento',
      emoji: '🎬',
      bucket: 'deseo',
      actual_cents: 100_000,
      budget_cents: null,
    },
    {
      category_id: 'cat-ahorro',
      category_name: 'Ahorro e Inversion',
      slug: 'ahorro-inversion',
      emoji: '💰',
      bucket: 'ahorro_inversion',
      actual_cents: 150_000,
      budget_cents: null,
    },
    {
      category_id: null,
      category_name: 'Sin categoría',
      slug: null,
      emoji: null,
      bucket: 'sin_categoria',
      actual_cents: 50_000,
      budget_cents: null,
    },
  ],
  investable_surplus: {
    data_sufficient: false,
    surplus_cents: 0,
    reason: 'building_emergency_fund',
    available_cents: 650_000,
    shortfall_cents: 0,
    income_cents: 1_000_000,
    spending_cents: 350_000,
    saved_cents: 150_000,
  },
  cash_flow_forecast: {
    data_sufficient: true,
    horizon_days: 30,
    income_data_sufficient: false,
    expected_income_cents: null,
    committed_bills_cents: 200_000,
    overdue_bills_cents: 100_000,
    overdue_bills_count: 1,
    projected_net_cents: null,
  },
};

describe('summary fixtures', () => {
  it.each([
    ['a brand-new user', NEW_USER_SUMMARY],
    ['an active month', ACTIVE_MONTH_SUMMARY],
  ])('the category breakdown of %s adds up to the month expense, as the API guarantees', (_name, fixture) => {
    const total = fixture.category_breakdown.reduce((sum, row) => sum + row.actual_cents, 0);

    expect(total).toBe(fixture.monthly_summary.expense_cents);
    expect(fixture.monthly_summary.spending_cents + fixture.monthly_summary.saved_cents).toBe(
      fixture.monthly_summary.expense_cents,
    );
  });
});

function renderDashboard(url = '/dinero') {
  return renderWithQuery(
    <MemoryRouter initialEntries={[url]}>
      <FinanceDashboard />
    </MemoryRouter>,
  );
}

describe('FinanceDashboard', () => {
  let summary: FinanceSummary;
  let trend: unknown;
  let bills: unknown[];

  beforeEach(() => {
    summary = NEW_USER_SUMMARY;
    trend = { months: [] };
    bills = [];
    vi.mocked(axios.get).mockImplementation((url: string) => {
      if (url.includes('/summary')) return Promise.resolve({ data: summary });
      if (url.includes('/trend')) return trend instanceof Error ? Promise.reject(trend) : Promise.resolve({ data: trend });
      if (url.includes('/recurring-bills')) return Promise.resolve({ data: bills });
      return Promise.resolve({ data: [] });
    });
    vi.mocked(axios.post).mockReset();
  });

  it('renders the live empty state, not a $0.00 month, for a brand-new user', async () => {
    renderDashboard();

    expect(await screen.findByRole('tablist', { name: 'Secciones de finanzas' })).toBeInTheDocument();
    expect(await screen.findByText(/Todavía no hay transacciones este mes/)).toBeInTheDocument();
    expect(screen.queryByText('Sobró')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar gasto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar primer movimiento' })).toBeInTheDocument();
  });

  it('opens the quick-add form when the URL has ?registrar=1', async () => {
    renderDashboard('/dinero?registrar=1');

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('opens and focuses the transaction form from the header button', async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByRole('button', { name: 'Registrar gasto' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Categoría')).toHaveFocus();
  });

  it('reaches Patrimonio and the other secondary sections from the "Más" menu', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText(/Todavía no hay transacciones este mes/);

    await user.click(screen.getByRole('button', { name: 'Más' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Categorías',
      'Patrimonio',
      'Excedente',
      'Facturas',
      'Impuestos',
      'Simulacro de crisis',
      'Mi inflación',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Patrimonio' }));

    expect(await screen.findByRole('heading', { name: /Patrimonio/ })).toBeInTheDocument();
  });

  it('shows Entró / Salió / Sobró for a month with money left over', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    renderDashboard();

    expect(await screen.findByText('Sobró')).toBeInTheDocument();
    expect(screen.getByText('Entró', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(formatCents(1_000_000))).toBeInTheDocument(); // income
    expect(screen.getByText(formatCents(500_000))).toBeInTheDocument(); // expense
    expect(screen.getByText(formatCents(650_000))).toBeInTheDocument(); // net, shown without sign
  });

  it('shows Faltó with a plain-language caption when spending exceeds income', async () => {
    summary = {
      ...ACTIVE_MONTH_SUMMARY,
      monthly_summary: { ...ACTIVE_MONTH_SUMMARY.monthly_summary, net_cents: -120_000 },
    };
    renderDashboard();

    expect(await screen.findByText('Faltó')).toBeInTheDocument();
    expect(screen.getByText('Gastaste más de lo que entró')).toBeInTheDocument();
    expect(screen.getByText(formatCents(120_000))).toBeInTheDocument();
  });

  it('lists spending bars longest first, with the uncategorized row as "Sin revisar"', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    renderDashboard();

    const bars = (await screen.findAllByRole('button', { name: /del gasto\. Ver movimientos/ })).map((b) => b.getAttribute('aria-label'));
    expect(bars.map((label) => label?.split(':')[0])).toEqual(['Alimentacion', 'Ahorro e Inversion', 'Entretenimiento', 'Sin revisar']);
  });

  it('offers to sort uncategorized movements automatically and reports the result', async () => {
    summary = {
      ...ACTIVE_MONTH_SUMMARY,
      monthly_summary: { ...ACTIVE_MONTH_SUMMARY.monthly_summary, uncategorized_count: 4 },
    };
    vi.mocked(axios.post).mockResolvedValue({ data: { categorized: 3 } });
    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByText('Faltan 4 movimientos por revisar.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ordenar automáticamente' }));

    expect(await screen.findByText('Se ordenaron 3 movimientos.')).toBeInTheDocument();
    expect(vi.mocked(axios.post).mock.calls[0][0]).toMatch(/\/finance\/categorize$/);
    expect(vi.mocked(axios.post).mock.calls[0][2]).toMatchObject({ params: { month: expect.stringMatching(/^\d{4}-\d{2}$/) } });
  });

  it('hides the banner when nothing is left to review', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    renderDashboard();
    await screen.findByText('Sobró');

    expect(screen.queryByRole('button', { name: 'Ordenar automáticamente' })).not.toBeInTheDocument();
  });

  it('invites to add a fixed payment when the space has none, and totals them when it has', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByText('Todavía no registras pagos fijos.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Agregar pago fijo' }));
    expect(await screen.findByRole('tab', { name: 'Pagos fijos', selected: true })).toBeInTheDocument();
  });

  it('totals the fixed payments per month', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    bills = [
      { id: 'b1', name: 'Luz', amount_cents: 80_000, currency: 'MXN', frequency: 'monthly', is_active: true, next_status: 'pending', next_due_date: '2099-01-10' },
      { id: 'b2', name: 'Internet', amount_cents: 40_000, currency: 'MXN', frequency: 'monthly', is_active: true, next_status: 'paid', next_due_date: null },
    ];
    renderDashboard();

    expect(await screen.findByText('Total fijo al mes')).toBeInTheDocument();
    expect(screen.getByText(formatCents(120_000))).toBeInTheDocument();
    expect(screen.getByText('Pagado')).toBeInTheDocument();
  });

  it('draws the six-month trend and degrades to a note when the endpoint fails', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    trend = { months: [{ month: '2026-08', income_cents: 900_000, expense_cents: 700_000 }] };
    const { unmount } = renderDashboard();

    expect(await screen.findByRole('img', { name: /entró \$9,000\.00, salió \$7,000\.00/ })).toBeInTheDocument();
    unmount();

    trend = new Error('503');
    renderDashboard();
    expect(await screen.findByText(/no está disponible por ahora/)).toBeInTheDocument();
  });

  it('keeps the category and surplus sections working for a brand-new user', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText(/Todavía no hay transacciones este mes/);

    await user.click(screen.getByRole('button', { name: 'Más' }));
    await user.click(screen.getByRole('menuitem', { name: 'Categorías' }));
    expect(await screen.findByText('Sin gastos ni presupuestos este mes')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Categorías' }));
    await user.click(screen.getByRole('menuitem', { name: 'Excedente' }));
    expect(await screen.findByText('Todavía no hay nada que proyectar')).toBeInTheDocument();
  });

  it('keeps the committed and overdue bills visible on the surplus section', async () => {
    summary = ACTIVE_MONTH_SUMMARY;
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Sobró');

    await user.click(screen.getByRole('button', { name: 'Más' }));
    await user.click(screen.getByRole('menuitem', { name: 'Excedente' }));

    expect(await screen.findByText('Pagos comprometidos')).toBeInTheDocument();
    expect(screen.getByText(/Incluye .* de 1 pago vencido/)).toHaveTextContent(formatCents(100_000));
  });
});
