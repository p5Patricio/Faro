import { useMemo } from 'react';
import { Link } from 'react-router';
import {
  IconBrandTelegram,
  IconBriefcase,
  IconChartLine,
  IconCurrencyBitcoin,
  IconExternalLink,
  IconInfoCircle,
  IconNews,
  IconTrendingDown,
  IconTrendingUp,
  IconWallet,
} from '@tabler/icons-react';
import { DonutChart } from '../../../components/charts/DonutChart.tsx';
import { GroupedBarChart } from '../../../components/charts/GroupedBarChart.tsx';
import { SparklineChart } from '../../../components/charts/SparklineChart.tsx';
import { StackedBarChart } from '../../../components/charts/StackedBarChart.tsx';
import { MissingValue } from '../../../components/ui/MissingData.tsx';
import { BASE_CURRENCY, formatCents, formatMonth } from '../../finance/lib/format.ts';
import {
  formatDecimalPrice,
  formatMarketQuote,
  formatRelativeTimeEs,
  formatShortMonthEs,
  formatSignedPctNumber,
  formatSignedPctString,
  safeExternalUrl,
  toneTextClass,
} from '../format.ts';
import { useHomeResource, type HomeResourceState } from '../hooks/useHomeResource.ts';
import type {
  DashboardCryptoResponse,
  DashboardSignalItem,
  DashboardSignalsResponse,
  FinanceHistoryMonth,
  HomeFinanceSummaryResponse,
  HomeMarketsOverviewResponse,
  HomePositionsResponse,
  NewsResponse,
  TelegramStatusResponse,
} from '../types.ts';
import { DashboardCard } from './DashboardCard.tsx';

const PORTFOLIO_SLICE_COLORS = [
  'var(--color-cat-vivienda)',
  'var(--color-cat-transporte)',
  'var(--color-beam)',
  'var(--color-cat-personales)',
  'var(--color-cat-alimentacion)',
];

function isHistoryMonthArray(value: HomeFinanceSummaryResponse['history']): value is FinanceHistoryMonth[] {
  return Array.isArray(value);
}

export function FinanceSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomeFinanceSummaryResponse>;
  className?: string;
} = {}) {
  const currentMonth = useMemo(() => formatMonth(), []);
  const params = useMemo(() => ({ month: currentMonth }), [currentMonth]);
  const internal = useHomeResource<HomeFinanceSummaryResponse>(
    '/finance/summary',
    'No se pudo cargar el resumen financiero.',
    params,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const summary = data?.monthly_summary;
  const insufficient =
    !loading &&
    !error &&
    (!data || data.data_sufficient === false || !summary || !summary.data_sufficient);
  const emptyReason = insufficient
    ? (data?.reason ?? 'Todavía no hay transacciones registradas este mes para resumir tus finanzas.')
    : null;

  const spendingCents: number | null = summary
    ? (summary.spending_cents ?? summary.expense_cents ?? null)
    : null;

  const chartData = useMemo(() => {
    if (!data || !summary) return [];
    if (isHistoryMonthArray(data.history) && data.history.length > 0) {
      return data.history.flatMap((entry) => {
        const expCents = entry.spending_cents ?? entry.expense_cents;
        if (entry.income_cents == null || expCents == null) return [];
        return [
          {
            key: formatShortMonthEs(entry.month),
            values: [entry.income_cents, expCents],
            formattedValues: [formatCents(entry.income_cents, BASE_CURRENCY), formatCents(expCents, BASE_CURRENCY)],
          },
        ];
      });
    }
    if (summary.income_cents == null || spendingCents === null) return [];
    return [
      {
        key: formatShortMonthEs(data.month),
        values: [summary.income_cents, spendingCents],
        formattedValues: [
          formatCents(summary.income_cents, BASE_CURRENCY),
          formatCents(spendingCents, BASE_CURRENCY),
        ],
      },
    ];
  }, [data, summary, spendingCents]);

  return (
    <DashboardCard
      title="Mis finanzas"
      icon={<IconWallet aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Resumen del mes actual: ingresos, gastos, ahorro y tasa de ahorro."
      to="/finanzas"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {!emptyReason && summary ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Ingresos</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-status-good">
                {summary.income_cents != null ? formatCents(summary.income_cents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Gastos</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {spendingCents !== null ? formatCents(spendingCents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Ahorrado</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-beam">
                {summary.saved_cents != null ? formatCents(summary.saved_cents, BASE_CURRENCY) : <MissingValue />}
              </dd>
            </div>
            <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
              <dt className="text-[11px] text-ink-muted">Tasa de ahorro</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                {summary.savings_rate_pct != null && Number.isFinite(summary.savings_rate_pct) ? (
                  `${summary.savings_rate_pct.toFixed(1)}%`
                ) : (
                  <MissingValue />
                )}
              </dd>
            </div>
          </dl>

          {chartData.length > 0 ? (
            <GroupedBarChart
              data={chartData}
              seriesLabels={['Ingresos', 'Gastos']}
              seriesColors={['var(--color-status-good)', 'var(--color-status-critical)']}
              ariaLabel={`Comparativa de ingresos y gastos: ${chartData
                .map((d) => `${d.key} ingresos ${d.formattedValues[0]}, gastos ${d.formattedValues[1]}`)
                .join('; ')}`}
            />
          ) : null}
        </div>
      ) : null}
    </DashboardCard>
  );
}

export function PortfolioSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomePositionsResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<HomePositionsResponse>(
    '/investments/positions',
    'No se pudo cargar tu portafolio de inversiones.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const positions = useMemo(() => data?.positions ?? [], [data?.positions]);
  const insufficient = !loading && !error && (!data || data.data_sufficient === false || positions.length === 0);
  const emptyReason = insufficient
    ? (data?.reason ?? 'Aún no tienes posiciones abiertas registradas en tu libro de inversiones.')
    : null;

  const { totalCostCents, topFive } = useMemo(() => {
    const bySymbol = new Map<string, number>();
    let total = 0;
    for (const position of positions) {
      total += position.cost_basis_mxn_cents;
      bySymbol.set(position.symbol, (bySymbol.get(position.symbol) ?? 0) + position.cost_basis_mxn_cents);
    }
    const sorted = [...bySymbol.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([symbol, cents]) => ({
        name: symbol,
        value: cents,
        formattedValue: formatCents(cents, BASE_CURRENCY),
      }));
    return { totalCostCents: total, topFive: sorted };
  }, [positions]);

  return (
    <DashboardCard
      title="Mi portafolio"
      icon={<IconBriefcase aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Conteo de posiciones y costo base acumulado en MXN de tus inversiones."
      to="/inversiones"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      <div className="space-y-3">
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
            <dt className="text-[11px] text-ink-muted">Posiciones</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{positions.length}</dd>
          </div>
          <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-2.5">
            <dt className="text-[11px] text-ink-muted">Costo base (MXN)</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
              {formatCents(totalCostCents, BASE_CURRENCY)}
            </dd>
          </div>
        </dl>

        {topFive.length > 0 ? (
          <div className="flex flex-col items-center gap-3 @[360px]:flex-row">
            <DonutChart
              data={topFive}
              colors={PORTFOLIO_SLICE_COLORS}
              centerLabel="Top 5"
              centerValue={`${positions.length} pos.`}
              ariaLabel={`Distribución del top 5 por costo base: ${topFive
                .map((item) => `${item.name} ${item.formattedValue}`)
                .join(', ')}`}
            />
            <ul className="w-full min-w-0 flex-1 space-y-1.5 text-xs">
              {topFive.map((item, index) => {
                const sharePct = totalCostCents > 0 ? Math.round((item.value / totalCostCents) * 100) : 0;
                return (
                  <li key={item.name} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: PORTFOLIO_SLICE_COLORS[index % PORTFOLIO_SLICE_COLORS.length] }}
                      />
                      <span className="truncate font-medium text-ink">{item.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-secondary">
                      {sharePct}% · {item.formattedValue}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <p className="flex items-start gap-1.5 text-[11px] text-ink-muted">
          <IconInfoCircle aria-hidden="true" size={14} stroke={1.75} className="mt-0.5 shrink-0" />
          <span>Valor de mercado aún no disponible; se muestra el costo base en MXN.</span>
        </p>
      </div>
    </DashboardCard>
  );
}

function SignalList({
  heading,
  items,
  tone,
  emptyText,
}: {
  heading: string;
  items: DashboardSignalItem[];
  tone: 'good' | 'critical';
  emptyText: string;
}) {
  const pillClass =
    tone === 'good'
      ? 'bg-status-good/15 text-status-good'
      : 'bg-status-critical/15 text-status-critical';
  const barColor = tone === 'good' ? 'var(--color-status-good)' : 'var(--color-status-critical)';

  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
        {tone === 'good' ? (
          <IconTrendingUp aria-hidden="true" size={14} stroke={1.75} className="text-status-good" />
        ) : (
          <IconTrendingDown aria-hidden="true" size={14} stroke={1.75} className="text-status-critical" />
        )}
        <span>{heading}</span>
      </h3>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-hairline/60 bg-inset/50 px-3 py-2 text-xs text-ink-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const confPct =
              item.confidence === null
                ? null
                : Math.min(100, Math.max(0, Math.round(item.confidence <= 1 ? item.confidence * 100 : item.confidence)));
            return (
              <li
                key={item.ticker}
                className="rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{item.ticker}</span>
                    <span className="ml-1.5 truncate text-ink-secondary">{item.name}</span>
                  </div>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${pillClass}`}>
                    {item.signal}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={`Confianza para ${item.ticker}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={confPct ?? undefined}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-inset"
                  >
                    {confPct !== null ? (
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${confPct}%`, backgroundColor: barColor }}
                      />
                    ) : null}
                  </div>
                  <span className="shrink-0 text-right text-[11px] tabular-nums text-ink-muted">
                    {confPct !== null ? `${confPct}%` : <MissingValue reason="Confianza no disponible" />}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SignalsSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<DashboardSignalsResponse>;
  className?: string;
} = {}) {
  const params = useMemo(() => ({ limit: 5 }), []);
  const internal = useHomeResource<DashboardSignalsResponse>(
    '/dashboard/signals',
    'No se pudieron cargar las señales de acciones.',
    params,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const insufficient = !loading && !error && (!data || !data.data_sufficient);
  const emptyReason = insufficient ? (data?.reason ?? 'Aún no hay predicciones disponibles.') : null;

  return (
    <DashboardCard
      title="Acciones con futuro y a descartar"
      icon={<IconTrendingUp aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Ranking del modelo con señales de compra (con futuro) y venta (a descartar) ordenadas por confianza."
      to="/mercados"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Señales generadas por el modelo cuantitativo</span>
          <Link to="/mapa-de-calor" className="font-medium text-cobalt hover:underline">
            Explorar mapa de calor
          </Link>
        </div>
      }
    >
      {!emptyReason && data ? (
        <div className="space-y-4">
          <SignalList
            heading="Acciones con futuro"
            items={(data.promising ?? []).slice(0, 5)}
            tone="good"
            emptyText="Sin acciones destacadas para compra en el último corte."
          />
          <SignalList
            heading="Acciones a descartar"
            items={(data.discard ?? []).slice(0, 5)}
            tone="critical"
            emptyText="Sin acciones señaladas para descartar en el último corte."
          />
        </div>
      ) : null}
    </DashboardCard>
  );
}

export function CryptoSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<DashboardCryptoResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<DashboardCryptoResponse>(
    '/dashboard/crypto',
    'No se pudieron cargar las criptomonedas.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const insufficient = !loading && !error && (!data || !data.data_sufficient);
  const emptyReason = insufficient ? (data?.reason ?? 'Aún no hay precios de criptomonedas disponibles.') : null;

  return (
    <DashboardCard
      title="Criptomonedas"
      icon={<IconCurrencyBitcoin aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Último precio, variación de 1 y 7 días, y tendencia reciente de criptoactivos."
      to="/mercados"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {!emptyReason && data ? (
        <ul className="space-y-2.5">
          {(data.items ?? []).map((coin) => {
            const d1 = formatSignedPctString(coin.change_1d_pct);
            const d7 = formatSignedPctString(coin.change_7d_pct);
            const sparkValues = coin.sparkline.map((point) => Number(point)).filter((num) => Number.isFinite(num));
            const trendTone = d7.tone !== 'neutral' ? d7.tone : d1.tone;
            const strokeColor =
              trendTone === 'good'
                ? 'var(--color-status-good)'
                : trendTone === 'critical'
                  ? 'var(--color-status-critical)'
                  : 'var(--color-cobalt)';

            return (
              <li
                key={coin.ticker}
                className="flex items-center justify-between gap-3 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">{coin.ticker}</p>
                  <p className="truncate text-[11px] text-ink-muted">{coin.name}</p>
                  <p className="mt-0.5 text-xs font-medium tabular-nums text-ink">
                    {formatDecimalPrice(coin.last_close)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <SparklineChart
                    values={sparkValues}
                    strokeColor={strokeColor}
                    ariaLabel={`Tendencia reciente de ${coin.name} (${coin.ticker}): 1d ${d1.text}, 7d ${d7.text}`}
                    className="h-8 w-20"
                  />
                  <div className="text-right text-[11px] tabular-nums">
                    <p className={toneTextClass(d1.tone)}>1d {d1.text}</p>
                    <p className={toneTextClass(d7.tone)}>7d {d7.text}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </DashboardCard>
  );
}

function sentimentMeta(label: string | null): { text: string; className: string } {
  const normalized = (label ?? '').trim().toLowerCase();
  if (normalized === 'positive') {
    return { text: 'Positivo', className: 'bg-status-good/15 text-status-good' };
  }
  if (normalized === 'negative') {
    return { text: 'Negativo', className: 'bg-status-critical/15 text-status-critical' };
  }
  if (normalized === 'neutral') {
    return { text: 'Neutral', className: 'bg-cobalt/15 text-cobalt' };
  }
  return { text: 'Sin dato', className: 'bg-surface-2 text-ink-muted' };
}

export function NewsSummaryCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<NewsResponse>;
  className?: string;
} = {}) {
  const params = useMemo(() => ({ limit: 8 }), []);
  const internal = useHomeResource<NewsResponse>(
    '/news',
    'No se pudieron cargar las noticias y el análisis de sentimiento.',
    params,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const insufficient = !loading && !error && (!data || !data.data_sufficient);
  const emptyReason = insufficient
    ? (data?.reason ?? 'Aún no hay noticias almacenadas. Configura FINNHUB_API_KEY para habilitarlas.')
    : null;

  const summary = data?.sentiment_summary;
  const segments = useMemo(() => {
    if (!summary) return [];
    const base = [
      { key: 'positive', label: 'Positivo', value: summary.positive, color: 'var(--color-status-good)' },
      { key: 'neutral', label: 'Neutral', value: summary.neutral, color: 'var(--color-cobalt)' },
      { key: 'negative', label: 'Negativo', value: summary.negative, color: 'var(--color-status-critical)' },
    ];
    if (summary.unscored > 0) {
      base.push({ key: 'unscored', label: 'Sin dato', value: summary.unscored, color: 'var(--color-hairline)' });
    }
    return base;
  }, [summary]);

  return (
    <DashboardCard
      title="Noticias y sentimiento"
      icon={<IconNews aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Titulares recientes del mercado junto con su clasificación de sentimiento."
      to="/mercados"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {!emptyReason && data ? (
        <div className="space-y-3.5">
          {summary && summary.total > 0 ? (
            <StackedBarChart
              segments={segments}
              ariaLabel={`Sentimiento de noticias en los últimos ${summary.window_days} días: ${summary.positive} positivas, ${summary.neutral} neutrales, ${summary.negative} negativas`}
            />
          ) : null}

          <ul className="space-y-2">
            {(data.items ?? []).slice(0, 8).map((item, index) => {
              const chip = sentimentMeta(item.sentiment_label);
              const href = safeExternalUrl(item.url);
              return (
                <li
                  key={`${item.ticker}-${item.published_at ?? index}`}
                  className="rounded-lg border border-hairline/40 bg-surface-2/45 px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-start gap-1 text-xs font-medium text-ink transition hover:text-cobalt"
                        >
                          <span className="line-clamp-2">{item.headline}</span>
                          <IconExternalLink aria-hidden="true" size={12} stroke={1.75} className="mt-0.5 shrink-0" />
                        </a>
                      ) : (
                        <p className="line-clamp-2 text-xs font-medium text-ink">{item.headline}</p>
                      )}
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        <span className="font-medium text-ink-secondary">{item.ticker}</span>
                        {item.source ? ` · ${item.source}` : ''} · {formatRelativeTimeEs(item.published_at)}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${chip.className}`}>
                      {chip.text}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </DashboardCard>
  );
}

export function MarketsTodayCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<HomeMarketsOverviewResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<HomeMarketsOverviewResponse>(
    '/markets/overview',
    'No se pudo cargar el panorama de mercados.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const indexItems = useMemo(() => {
    const groups = data?.groups ?? [];
    const indexGroups = groups.filter((group) => group.key.toLowerCase().startsWith('indices'));
    const sourceGroups = indexGroups.length > 0 ? indexGroups : groups;
    return sourceGroups.flatMap((group) => group.items).slice(0, 6);
  }, [data?.groups]);

  const insufficient = !loading && !error && (!data || data.data_sufficient === false || indexItems.length === 0);
  const emptyReason = insufficient ? (data?.reason ?? 'Sin cotizaciones de índices disponibles por ahora.') : null;

  return (
    <DashboardCard
      title="Mercados hoy"
      icon={<IconChartLine aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Variación diaria de los principales índices bursátiles monitoreados."
      to="/panorama"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Link to="/macro" className="font-medium text-cobalt hover:underline">
            Ver indicadores macro
          </Link>
          <Link to="/mapa-de-calor" className="font-medium text-cobalt hover:underline">
            Mapa de calor
          </Link>
        </div>
      }
    >
      <ul className="space-y-2">
        {indexItems.map((item) => {
          const pct = formatSignedPctNumber(item.change_pct);
          return (
            <li
              key={item.ticker}
              className="flex items-center justify-between gap-2 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{item.name}</p>
                <p className="text-[11px] text-ink-muted">{item.ticker}</p>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="font-semibold text-ink">
                  {Number.isFinite(item.last) ? (
                    formatMarketQuote(item.last, item.unit, item.currency)
                  ) : (
                    <MissingValue reason="Sin cotización" />
                  )}
                </p>
                <p className={`text-[11px] font-medium ${toneTextClass(pct.tone)}`}>
                  {Number.isFinite(item.change_pct) ? pct.text : <MissingValue reason="Sin variación diaria" />}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </DashboardCard>
  );
}

export function TelegramStatusCard({
  resource,
  className,
}: {
  resource?: HomeResourceState<TelegramStatusResponse>;
  className?: string;
} = {}) {
  const internal = useHomeResource<TelegramStatusResponse>(
    '/telegram/status',
    'No se pudo consultar el estado del bot de Telegram.',
    undefined,
    !resource,
  );
  const { data, loading, error, refetch } = resource ?? internal;

  const emptyReason = !loading && !error && !data ? 'Sin información del bot de Telegram por ahora.' : null;

  return (
    <DashboardCard
      title="Bot de Telegram"
      icon={<IconBrandTelegram aria-hidden="true" size={18} stroke={1.75} />}
      tooltip="Estado del bot de Telegram, última sincronización y actividad de los últimos 7 días."
      to="/telegram"
      loading={loading}
      error={error}
      onRetry={() => void refetch()}
      emptyReason={emptyReason}
      className={className}
    >
      {data ? (
        <div className="space-y-3">
          <dl className="grid grid-cols-1 gap-2">
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Configurado</dt>
              <dd className={`font-semibold ${data.configured ? 'text-status-good' : 'text-status-warning'}`}>
                {data.configured ? 'Sí' : 'No'}
              </dd>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Última sincronización</dt>
              <dd className="font-medium text-ink">{formatRelativeTimeEs(data.last_sync_at)}</dd>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs">
              <dt className="text-ink-muted">Sincronizaciones (7 d)</dt>
              <dd className="font-semibold tabular-nums text-ink">{data.syncs_last_7d ?? 0}</dd>
            </div>
          </dl>

          {!data.data_sufficient && data.reason ? (
            <div className="flex items-start gap-2 rounded-lg border border-dashed border-hairline/80 bg-inset/60 p-3 text-xs text-ink-secondary">
              <IconInfoCircle aria-hidden="true" size={15} stroke={1.75} className="mt-0.5 shrink-0 text-ink-muted" />
              <p className="leading-relaxed">{data.reason}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </DashboardCard>
  );
}
