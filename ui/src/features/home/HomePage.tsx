import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import ActivityRibbon from '../../components/reactbits/ActivityRibbon.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { formatGain, gainTone } from '../investments/api.ts';
import { AiBriefPanel } from './AiBriefPanel.tsx';
import { actionLabel } from '../../lib/actionLabel.ts';
import { cn } from '../../lib/cn.ts';
import { SpendingBars } from '../finance/components/SpendingBars.tsx';
import { useFinanceRecurringBills, useFinanceSummary, useFinanceTrend } from '../finance/hooks/useFinanceApi.ts';
import { BASE_CURRENCY, formatCents, formatMonth, formatMonthLabel, formatShortDate } from '../finance/lib/format.ts';
import { formatRelativeTimeEs, formatSpanishFullDate, normalizeHeadline, safeExternalUrl } from './format.ts';
import { useHomeResource } from './hooks/useHomeResource.ts';
import { DEFAULT_SPACE, useFinanceSpace } from '../finance/space.ts';
import { attentionLine, billsOutlook, expenseChangePct, greetingFor, monthToShow, spendingSeries } from './lib.ts';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
import type { DashboardSignalItem, DashboardSignalsResponse, HomePositionsResponse, NewsResponse } from './types.ts';

interface Status {
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** Shows the card body only when its own data is ready; a failure stays inside the card. */
function State({ status, empty, children }: { status: Status; empty?: string | null; children: ReactNode }) {
  if (status.error) {
    return (
      <div role="alert" className="space-y-2 py-1 text-sm text-status-critical">
        <p>{status.error}</p>
        <button type="button" onClick={() => void status.refetch()} className="focus-ring rounded-md border border-hairline px-2.5 py-1 text-xs font-medium text-ink hover:border-cobalt">
          Reintentar
        </button>
      </div>
    );
  }
  if (status.loading) return <div aria-busy="true" className="h-10 animate-pulse rounded bg-surface-2" />;
  if (empty) return <p className="py-1 text-sm text-ink-muted">{empty}</p>;
  return <>{children}</>;
}

function Tile({ label, status, empty, highlight, children }: { label: string; status: Status; empty?: string | null; highlight?: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className={cn('rounded-lg border p-4', highlight ? 'border-beam/50 bg-beam/10' : 'border-hairline/70 bg-surface')}>
      <h2 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-ink-secondary">{label}</h2>
      <State status={status} empty={empty}>{children}</State>
    </section>
  );
}

const money = (cents: number) => formatCents(cents, BASE_CURRENCY);

function SignalRow({ item }: { item: DashboardSignalItem }) {
  const buy = item.signal === 'BUY';
  return (
    <li className="flex items-center justify-between gap-2 py-1.5 text-sm">
      <span className="min-w-0 truncate"><span className="font-semibold text-ink">{item.ticker}</span> <span className="text-ink-secondary">{item.name}</span></span>
      <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold', buy ? 'bg-status-good/15 text-status-good' : 'bg-status-critical/15 text-status-critical')}>{actionLabel(item.signal)}</span>
    </li>
  );
}

const SENTIMENT: Record<string, { text: string; className: string }> = {
  positive: { text: 'Positivo', className: 'bg-status-good/15 text-status-good' },
  negative: { text: 'Negativo', className: 'bg-status-critical/15 text-status-critical' },
  neutral: { text: 'Neutral', className: 'bg-cobalt/15 text-cobalt' },
};

export function HomePage() {
  const navigate = useNavigate();
  const now = useMemo(() => new Date(), []);
  const currentMonth = useMemo(() => formatMonth(now), [now]);
  // Only the user's own space shows markets; other spaces (Mis papás) are money-only.
  const showMarkets = useFinanceSpace().space === DEFAULT_SPACE;
  const params5 = useMemo(() => ({ limit: 5 }), []);
  const params6 = useMemo(() => ({ limit: 12 }), []);

  // A year of totals tells us which month actually has data.
  const trend = useFinanceTrend(currentMonth, 12);
  const month = monthToShow(trend.data?.months ?? [], currentMonth);
  const spending = useMemo(() => spendingSeries(trend.data?.months ?? []), [trend.data]);
  const isFallback = month !== currentMonth;
  const summary = useFinanceSummary(month);
  const billsResource = useFinanceRecurringBills();
  // A malformed payload must not take the page down: treat it as no bills.
  const bills = useMemo(() => (Array.isArray(billsResource.data) ? billsResource.data : []), [billsResource.data]);
  const positions = useHomeResource<HomePositionsResponse>('/investments/positions', 'No se pudo cargar tu portafolio de inversiones.');
  const signals = useHomeResource<DashboardSignalsResponse>('/dashboard/signals', 'No se pudieron cargar las señales.', params5);
  const news = useHomeResource<NewsResponse>('/news', 'No se pudieron cargar las noticias.', params6);

  const outlook = useMemo(() => billsOutlook(bills, now), [bills, now]);
  const upcoming = useMemo(
    () => bills.filter((bill) => bill.is_active && bill.next_status !== 'paid' && bill.next_due_date)
      .sort((a, b) => String(a.next_due_date).localeCompare(String(b.next_due_date))).slice(0, 5),
    [bills],
  );
  const attention = billsResource.error ? '' : billsResource.loading ? 'Revisando tus pendientes…' : attentionLine(outlook);

  const monthly = summary.data?.monthly_summary;
  const hasMonth = monthly?.data_sufficient;
  const monthName = formatMonthLabel(month).split(' ')[0];
  const currentMonthName = formatMonthLabel(currentMonth).split(' ')[0];
  const change = monthly && !trend.error ? expenseChangePct(trend.data?.months ?? [], month, monthly.expense_cents) : null;
  const nextBill = outlook.dueThisWeek[0];
  const positionList = positions.data?.positions ?? [];
  const invested = positionList.reduce((sum, item) => sum + item.cost_basis_mxn_cents, 0);
  const valuation = positions.data?.valuation;
  const signalsEmpty = signals.data && !signals.data.data_sufficient ? (signals.data.reason ?? 'Aún no hay señales disponibles.') : null;
  const newsItems = useMemo(() => {
    const seen = new Set<string>();
    return (news.data?.items ?? []).filter((item) => {
      const key = normalizeHeadline(item.headline);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 5);
  }, [news.data]);
  const newsEmpty = news.data && (!news.data.data_sufficient || newsItems.length === 0) ? (news.data.reason ?? 'Aún no hay noticias recientes.') : null;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink md:text-3xl">{greetingFor(now)}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{formatSpanishFullDate(now)}{attention ? ` · ${attention}` : ''}</p>
        </div>
        <Link to="/dinero?registrar=1" className="focus-ring touch-target inline-flex h-10 items-center rounded-lg bg-cobalt px-4 text-sm font-medium text-canvas hover:opacity-90">
          Registrar gasto
        </Link>
      </header>

      {isFallback ? (
        <p className="rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink-secondary">
          {capitalize(currentMonthName)} aún no tiene movimientos; te muestro {monthName}, el último mes con datos.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label={isFallback ? `Te quedó en ${monthName}` : 'Te queda este mes'} highlight status={summary} empty={hasMonth ? null : 'Aún no hay movimientos este mes.'}>
          <p className="text-2xl font-semibold tabular-nums text-ink">{money((monthly?.income_cents ?? 0) - (monthly?.expense_cents ?? 0))}</p>
          <p className="text-xs text-ink-secondary">de {money(monthly?.income_cents ?? 0)} que entraron</p>
        </Tile>
        <Tile label={`Salió en ${monthName}`} status={summary} empty={hasMonth ? null : 'Aún no hay gastos este mes.'}>
          <p className="text-2xl font-semibold tabular-nums text-ink">{money(monthly?.expense_cents ?? 0)}</p>
          {change === null ? null : (
            <p className={cn('text-xs', change > 0 ? 'text-status-critical' : 'text-status-good')}>
              {change > 0 ? '▲' : change < 0 ? '▼' : ''} {Math.abs(change)}% vs mes anterior
            </p>
          )}
        </Tile>
        <Tile label="Por pagar esta semana" status={billsResource}>
          <p className="text-2xl font-semibold tabular-nums text-ink">{money(outlook.weekTotalCents)}</p>
          <p className="truncate text-xs text-ink-secondary">
            {nextBill ? `Sigue: ${nextBill.name}, ${formatShortDate(String(nextBill.next_due_date))}` : 'Nada por vencer'}
          </p>
        </Tile>
        <Tile label="Inversiones" status={positions} empty={positionList.length === 0 ? 'Aún no registras inversiones.' : null}>
          {valuation && valuation.value_mxn_cents !== null && valuation.gain_mxn_cents !== null ? (
            <>
              <p className="text-2xl font-semibold tabular-nums text-ink">{money(valuation.value_mxn_cents)}</p>
              <p className={cn('text-xs tabular-nums', gainTone(valuation.gain_mxn_cents))}>{formatGain(valuation.gain_mxn_cents, valuation.gain_pct)}</p>
              <p className="text-xs text-ink-secondary">
                valor de <Link to="/dinero/inversiones" className="text-cobalt hover:underline">{valuation.valued_count === valuation.total_count ? `${valuation.total_count} posiciones` : `${valuation.valued_count} de ${valuation.total_count} posiciones`}</Link>
              </p>
            </>
          ) : (
            <>
              <p className="text-2xl font-semibold tabular-nums text-ink">{money(invested)}</p>
              <p className="text-xs text-ink-secondary">invertido (costo) · <Link to="/dinero/inversiones" className="text-cobalt hover:underline">{positionList.length} posiciones</Link></p>
            </>
          )}
        </Tile>
      </div>

      {spending.length >= 2 ? (
        <ActivityRibbon
          data={spending}
          label="Gasto mes a mes"
          unit={BASE_CURRENCY}
          formatValue={(pesos) => money(Math.round(pesos * 100))}
          color="var(--color-beam)"
          upIsGood={false}
          height={96}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          {summary.error || summary.loading || !summary.data ? (
            <Panel title="¿En qué se fue?"><State status={summary}>{null}</State></Panel>
          ) : (
            <>
              <SpendingBars breakdown={summary.data.category_breakdown ?? []} onSelectCategory={() => navigate('/dinero')} />
              {(monthly?.uncategorized_count ?? 0) > 0 ? (
                <p className="text-sm text-ink-secondary">
                  {monthly?.uncategorized_count} sin categoría · <Link to="/dinero" className="font-medium text-cobalt hover:underline">Revisar</Link>
                </p>
              ) : null}
            </>
          )}
        </div>
        <Panel title="Próximos pagos" actions={<Link to="/dinero" className="text-xs font-medium text-cobalt hover:underline">Ver todos</Link>}>
          <State status={billsResource} empty={upcoming.length === 0 ? 'No tienes pagos pendientes.' : null}>
            <ul className="divide-y divide-hairline/60">
              {upcoming.map((bill) => (
                <li key={bill.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-ink">{bill.name} <span className="text-xs text-ink-secondary">· {formatShortDate(String(bill.next_due_date))}</span></span>
                  <span className="tabular-nums text-ink">{formatCents(bill.amount_cents, bill.currency)}</span>
                </li>
              ))}
            </ul>
          </State>
        </Panel>
      </div>

      {showMarkets ? <AiBriefPanel /> : null}

      {showMarkets ? (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Señales de hoy" actions={<Link to="/mercados" className="text-xs font-medium text-cobalt hover:underline">Ver mercados</Link>}>
          <State status={signals} empty={signalsEmpty}>
            <ul className="divide-y divide-hairline/60">
              {[...(signals.data?.promising ?? []).slice(0, 3), ...(signals.data?.discard ?? []).slice(0, 2)].map((item) => (
                <SignalRow key={`${item.signal}-${item.ticker}`} item={item} />
              ))}
            </ul>
            {signals.data?.revoked?.length ? (
              <details className="mt-3 border-t border-hairline/60 pt-3 text-xs text-ink-secondary">
                <summary className="cursor-pointer">
                  {signals.data.revoked.length === 1
                    ? '1 señal oculta por no superar al S&P 500'
                    : `${signals.data.revoked.length} señales ocultas por no superar al S&P 500`}
                </summary>
                <ul className="mt-2 space-y-1">
                  {signals.data.revoked.map((item) => (
                    <li key={item.ticker}>
                      {item.ticker}: {item.mean_excess_pct.toLocaleString('es-MX')} puntos contra el índice en {item.calls} señales
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </State>
        </Panel>
        <Panel title="Noticias que importan" actions={<Link to="/mercados" className="text-xs font-medium text-cobalt hover:underline">Ver más</Link>}>
          <State status={news} empty={newsEmpty}>
            <ul className="divide-y divide-hairline/60">
              {newsItems.map((item) => {
                const chip = SENTIMENT[(item.sentiment_label ?? '').toLowerCase()];
                const url = safeExternalUrl(item.url);
                return (
                  <li key={normalizeHeadline(item.headline)} className="flex items-start justify-between gap-2 py-2">
                    <div className="min-w-0 text-sm">
                      {url ? <a href={url} target="_blank" rel="noreferrer" className="line-clamp-2 text-ink hover:text-cobalt">{item.headline}</a> : <p className="line-clamp-2 text-ink">{item.headline}</p>}
                      <p className="text-xs text-ink-muted">{item.ticker} · {formatRelativeTimeEs(item.published_at)}</p>
                    </div>
                    {chip ? <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-xs font-medium', chip.className)}>{chip.text}</span> : null}
                  </li>
                );
              })}
            </ul>
          </State>
        </Panel>
      </div>
      ) : null}
    </div>
  );
}
