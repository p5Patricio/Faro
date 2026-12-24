import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { IconAlertTriangle, IconChevronDown, IconChevronLeft, IconChevronRight, IconPlus } from '@tabler/icons-react';
import WarmTooltip from '../../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { SkeletonLines, SkeletonMetrics } from '../../components/ui/Skeleton.tsx';
import { Drawer } from '../../components/ui/Drawer.tsx';
import { InfoLabel } from '../../components/ui/Tooltip.tsx';
import { cn } from '../../lib/cn.ts';
import {
  useFinanceAccounts,
  useFinanceCategories,
  useFinanceGoals,
  useFinanceNetWorth,
  useFinanceRecurringBills,
  useFinanceSummary,
  useFinanceTransactions,
} from './hooks/useFinanceApi.ts';
import { useFinanceSpace } from './space.ts';
import { formatMonth, formatMonthLabel, shiftMonth } from './lib/format.ts';
import { ResumenTab } from './components/ResumenTab.tsx';
import { CategoryBreakdownPanel } from './components/CategoryBreakdownPanel.tsx';
import { NetWorthPanel } from './components/NetWorthPanel.tsx';
import { RecurringBillsPanel } from './components/RecurringBillsPanel.tsx';
import { GoalsPanel } from './components/GoalsPanel.tsx';
import { InvestableSurplusPanel } from './components/InvestableSurplusPanel.tsx';
import { LocalAiPanel } from './components/LocalAiPanel.tsx';
import { TransactionsPanel } from './components/TransactionsPanel.tsx';
import { TransactionForm } from './components/TransactionForm.tsx';
import { CfdiPanel } from './components/CfdiPanel.tsx';
import { CrisisPanel } from './components/CrisisPanel.tsx';
import { InflationPanel } from './components/InflationPanel.tsx';
import { TaxPanel } from './components/TaxPanel.tsx';

type FinanceSection = 'resumen' | 'categorias' | 'patrimonio' | 'recurrentes' | 'metas' | 'excedente' | 'movimientos' | 'facturas' | 'impuestos' | 'crisis' | 'inflacion';

interface SectionOption {
  value: FinanceSection;
  label: string;
}

const MAIN_TABS: SectionOption[] = [
  { value: 'resumen', label: 'Resumen' },
  { value: 'movimientos', label: 'Movimientos' },
  { value: 'recurrentes', label: 'Pagos fijos' },
  { value: 'metas', label: 'Metas' },
];

const MORE_OPTIONS: SectionOption[] = [
  { value: 'categorias', label: 'Categorías' },
  { value: 'patrimonio', label: 'Patrimonio' },
  { value: 'excedente', label: 'Excedente' },
  { value: 'facturas', label: 'Facturas' },
  { value: 'impuestos', label: 'Impuestos' },
  { value: 'crisis', label: 'Simulacro de crisis' },
  { value: 'inflacion', label: 'Mi inflación' },
];

const TAB_CLASS = 'touch-target shrink-0 whitespace-nowrap rounded-t pb-3 pt-1 text-sm font-semibold transition-colors focus-ring';

/** Movements filter set from the Resumen: `null` = only uncategorized, a string = one category. */
type MovementsFilter = { categoryId: string | null } | null;

/**
 * Anchor-positioned animated tab underline (per modern-web-guidance's
 * anchor-positioning-tab-underline pattern), with a `border-bottom`
 * fallback for browsers without `position-anchor` support and a
 * `prefers-reduced-motion` guard on the transition. Scoped to this
 * component only (not shared with the Mercados tab bar) via the
 * `.finance-tabs` class.
 */
const FINANCE_TABS_STYLE = `
  .finance-tabs { position: relative; }
  .finance-tab-active { anchor-name: --finance-active-tab; }
  .finance-tab-underline {
    position: absolute;
    inset-block-end: -1px;
    block-size: 2px;
    background: var(--color-beam);
    position-anchor: --finance-active-tab;
    inset-inline-start: anchor(left);
    inset-inline-end: anchor(right);
    pointer-events: none;
  }
  @supports not (position-anchor: auto) {
    .finance-tab-active {
      border-bottom: 2px solid var(--color-beam);
      padding-bottom: 10px;
      margin-bottom: -1px;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .finance-tab-underline { transition: inset 0.2s ease; }
  }
`;

/**
 * Container for the personal-finance dashboard: owns the active section and
 * the selected month, fetches every resource via `hooks/useFinanceApi.ts`,
 * and hands already-fetched data down to presentational panels.
 */
export function FinanceDashboard() {
  const [month, setMonth] = useState(() => formatMonth());
  const [section, setSection] = useState<FinanceSection>('resumen');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filter, setFilter] = useState<MovementsFilter>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const { name: spaceName } = useFinanceSpace();
  const [searchParams, setSearchParams] = useSearchParams();
  const summary = useFinanceSummary(month);
  const categories = useFinanceCategories();
  const accounts = useFinanceAccounts();
  const netWorth = useFinanceNetWorth();
  const recurringBills = useFinanceRecurringBills();
  const goals = useFinanceGoals();
  const transactions = useFinanceTransactions({ month, limit: 500 });

  const noopRefresh = useCallback(() => undefined, []);
  const openNewTransaction = useCallback(() => setDrawerOpen(true), []);

  // Deep link from Home: `/dinero?registrar=1` opens the quick-add form once.
  const wantsQuickAdd = searchParams.get('registrar') === '1';
  if (wantsQuickAdd && !drawerOpen) setDrawerOpen(true);
  useEffect(() => {
    if (!wantsQuickAdd) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('registrar');
        return next;
      },
      { replace: true },
    );
  }, [wantsQuickAdd, setSearchParams]);

  const filteredTransactions = useMemo(
    () =>
      filter === null
        ? transactions.data
        : transactions.data.filter((row) => (filter.categoryId === null ? row.category_id === null : row.category_id === filter.categoryId)),
    [transactions.data, filter],
  );
  const filterLabel =
    filter === null ? null : filter.categoryId === null ? 'Sin revisar' : (categories.data.find((c) => c.id === filter.categoryId)?.name ?? 'Categoría');

  const goTo = useCallback((next: FinanceSection) => {
    setSection(next);
    setMoreOpen(false);
    if (next !== 'movimientos') setFilter(null);
  }, []);
  const reviewMovements = useCallback((categoryId?: string | null) => {
    setFilter(categoryId === undefined ? null : { categoryId });
    setSection('movimientos');
  }, []);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const close = (event: MouseEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [moreOpen]);

  const firstLoad = summary.loading && !summary.data && categories.loading;
  const referenceDataFailed = Boolean(categories.error || accounts.error);

  let sectionContent: ReactNode;
  if (section === 'resumen') {
    sectionContent = (
      <ResumenTab
        summary={summary.data}
        month={month}
        loading={summary.loading}
        error={summary.error}
        onAddTransaction={openNewTransaction}
        onGoToBills={() => goTo('recurrentes')}
        onReviewMovements={reviewMovements}
      />
    );
  } else if (section === 'categorias') {
    sectionContent = (
      <CategoryBreakdownPanel
        breakdown={summary.data?.category_breakdown ?? []}
        categories={categories.data}
        month={month}
        loading={summary.loading}
        error={summary.error}
        onSaved={noopRefresh}
      />
    );
  } else if (section === 'patrimonio') {
    sectionContent = (
      <NetWorthPanel
        snapshots={netWorth.data}
        loading={netWorth.loading}
        error={netWorth.error}
        onSaved={noopRefresh}
      />
    );
  } else if (section === 'recurrentes') {
    sectionContent = (
      <RecurringBillsPanel
        bills={recurringBills.data}
        categories={categories.data}
        accounts={accounts.data}
        loading={recurringBills.loading}
        error={recurringBills.error}
        onChanged={noopRefresh}
      />
    );
  } else if (section === 'metas') {
    sectionContent = (
      <GoalsPanel
        goals={goals.data}
        emergencyFund={summary.data?.emergency_fund ?? null}
        loading={goals.loading}
        error={goals.error}
        onChanged={noopRefresh}
      />
    );
  } else if (section === 'excedente') {
    sectionContent = summary.data ? (
      <InvestableSurplusPanel
        investableSurplus={summary.data.investable_surplus}
        fireNumber={summary.data.fire_number}
        subscriptions={summary.data.subscriptions}
        cashFlowForecast={summary.data.cash_flow_forecast}
        emergencyFund={summary.data.emergency_fund}
        history={summary.data.history}
        netWorth={summary.data.net_worth}
        onAddTransaction={openNewTransaction}
        onNavigateSection={goTo}
      />
    ) : (
      <Panel
        title={(
          <h2 className="truncate text-sm font-medium text-ink">
            <InfoLabel
              label="Excedente invertible"
              hint="Dinero que te sobró en el mes después de gastos y que queda disponible una vez cubierto tu fondo de emergencia."
            />
          </h2>
        )}
      >
        {summary.error ? (
          <EmptyState
            variant="error"
            icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
            title="No se pudo cargar el resumen"
          />
        ) : (
          <SkeletonLines rows={3} />
        )}
      </Panel>
    );
  } else if (section === 'facturas') {
    sectionContent = <CfdiPanel />;
  } else if (section === 'impuestos') {
    sectionContent = <TaxPanel />;
  } else if (section === 'crisis') {
    sectionContent = <CrisisPanel />;
  } else if (section === 'inflacion') {
    sectionContent = <InflationPanel />;
  } else {
    sectionContent = (
      <div className="space-y-5">
        <LocalAiPanel key={month} month={month} categories={categories.data} />
        <TransactionsPanel
          transactions={filteredTransactions}
          categories={categories.data}
          accounts={accounts.data}
          loading={transactions.loading}
          error={transactions.error}
          onChanged={noopRefresh}
          onAddTransaction={openNewTransaction}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <style>{FINANCE_TABS_STYLE}</style>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-display text-[28px] font-medium leading-none text-ink">
            {spaceName ? <span className="text-ink-secondary">{spaceName} · </span> : null}
            <span className="first-letter:uppercase">{formatMonthLabel(month)}</span>
          </p>
          <div className="flex items-center gap-1.5">
            <IconButton
              onClick={() => setMonth((current) => shiftMonth(current, -1))}
              className="touch-target h-8 w-8 rounded-lg border border-hairline bg-surface text-ink-secondary hover:border-hairline hover:bg-surface-2 hover:text-ink-secondary"
              aria-label="Mes anterior"
              tooltip="Ir al mes anterior"
              side="bottom"
              icon={<IconChevronLeft aria-hidden="true" size={16} stroke={1.75} />}
            />
            <IconButton
              onClick={() => setMonth((current) => shiftMonth(current, 1))}
              className="touch-target h-8 w-8 rounded-lg border border-hairline bg-surface text-ink-secondary hover:border-hairline hover:bg-surface-2 hover:text-ink-secondary"
              aria-label="Mes siguiente"
              tooltip="Ir al mes siguiente"
              side="bottom"
              icon={<IconChevronRight aria-hidden="true" size={16} stroke={1.75} />}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <WarmTooltip
            content="Registrar un ingreso, gasto o transferencia"
            side="bottom"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <button
              type="button"
              onClick={openNewTransaction}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-beam px-4 text-sm font-semibold text-canvas transition hover:brightness-105"
            >
              <IconPlus aria-hidden="true" size={16} stroke={1.75} />
              Registrar gasto
            </button>
          </WarmTooltip>
        </div>
      </div>

      {referenceDataFailed ? (
        <div className="rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-ink">
          No se pudieron cargar categorías o cuentas; los formularios de esta sección pueden no funcionar
          correctamente.
        </div>
      ) : null}

      <div className="finance-tabs border-b border-hairline">
        <div className="flex items-end gap-6">
        <div
          role="tablist"
          aria-label="Secciones de finanzas"
          className="flex gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            const index = MAIN_TABS.findIndex((option) => option.value === section);
            if (index < 0) return;
            event.preventDefault();
            const delta = event.key === 'ArrowRight' ? 1 : -1;
            goTo(MAIN_TABS[(index + delta + MAIN_TABS.length) % MAIN_TABS.length].value);
          }}
        >
          {MAIN_TABS.map((option) => {
            const active = option.value === section;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                id={`finanzas-tab-${option.value}`}
                aria-controls={`finanzas-panel-${option.value}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => goTo(option.value)}
                className={cn(TAB_CLASS, active ? 'finance-tab-active text-ink' : 'text-ink-muted hover:text-ink-secondary')}
              >
                {option.label}
              </button>
            );
          })}
        </div>
          <div ref={moreRef} className="relative">
            <button
              type="button"
              id={MORE_OPTIONS.some((o) => o.value === section) ? `finanzas-tab-${section}` : undefined}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setMoreOpen(false);
              }}
              className={cn(
                TAB_CLASS,
                'inline-flex items-center gap-1',
                MORE_OPTIONS.some((o) => o.value === section) ? 'finance-tab-active text-ink' : 'text-ink-muted hover:text-ink-secondary',
              )}
            >
              {MORE_OPTIONS.find((o) => o.value === section)?.label ?? 'Más'}
              <IconChevronDown aria-hidden="true" size={14} stroke={1.75} />
            </button>
            {moreOpen ? (
              <div
                role="menu"
                aria-label="Más secciones"
                className="absolute right-0 top-full z-20 mt-1 min-w-40 rounded-lg border border-hairline bg-surface py-1 shadow-lg"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setMoreOpen(false);
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
                  const at = items.indexOf(document.activeElement as HTMLElement);
                  items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
                }}
              >
                {MORE_OPTIONS.map((option, index) => (
                  <button
                    key={option.value}
                    type="button"
                    role="menuitem"
                    autoFocus={index === 0}
                    onClick={() => goTo(option.value)}
                    className="focus-ring block w-full px-3 py-2 text-left text-sm text-ink hover:bg-surface-2"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <span aria-hidden="true" className="finance-tab-underline" />
      </div>

      {section === 'movimientos' && filterLabel ? (
        <p className="flex items-center gap-3 text-sm text-ink-secondary">
          Mostrando: <strong className="text-ink">{filterLabel}</strong>
          <button type="button" onClick={() => setFilter(null)} className="focus-ring rounded text-cobalt underline">
            Quitar filtro
          </button>
        </p>
      ) : null}

      <div
        role="tabpanel"
        id={`finanzas-panel-${section}`}
        aria-labelledby={`finanzas-tab-${section}`}
        tabIndex={0}
        className="focus:outline-none"
      >
        {firstLoad ? (
          <Panel>
            <SkeletonMetrics count={4} />
            <div className="mt-4">
              <SkeletonLines rows={3} />
            </div>
          </Panel>
        ) : (
          sectionContent
        )}
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Nueva transacción">
        <TransactionForm
          categories={categories.data}
          accounts={accounts.data}
          autoFocusFirstField
          onSaved={() => {
            setDrawerOpen(false);
          }}
          onCancel={() => setDrawerOpen(false)}
        />
      </Drawer>
    </div>
  );
}
