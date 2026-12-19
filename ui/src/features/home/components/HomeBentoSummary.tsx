import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  IconBriefcase,
  IconClock,
  IconCurrencyBitcoin,
  IconNews,
  IconTrendingUp,
  IconWallet,
} from '@tabler/icons-react';
import MagicBento, { type MagicBentoItem } from '../../../components/reactbits/MagicBento.tsx';
import { RelativeTime } from '../../../components/ui/Countdown.tsx';
import { MissingValue } from '../../../components/ui/MissingData.tsx';
import { readCssColor, useTheme, type Theme } from '../../../lib/theme.ts';
import { useReducedMotion } from '../../../lib/useReducedMotion.ts';
import { BASE_CURRENCY, formatCents } from '../../finance/lib/format.ts';
import { formatDecimalPrice, formatSignedPctString, toneTextClass } from '../format.ts';
import { pickSoonestJob, type HomeDashboardData } from '../hooks/useHomeDashboardData.ts';

function resolveBentoGlow(theme: Theme): string {
  const domMatches = typeof document !== 'undefined' && document.documentElement.dataset.theme === theme;
  if (theme === 'light') {
    return domMatches ? readCssColor('--color-cobalt', '#2453cc') : '#2453cc';
  }
  return domMatches ? readCssColor('--color-cobalt', '#4472e6') : '#4472e6';
}

interface BentoMetricTileProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  detail: string;
  loading?: boolean;
  valueClassName?: string;
}

function BentoMetricTile({
  icon,
  label,
  value,
  detail,
  loading = false,
  valueClassName = 'text-ink',
}: BentoMetricTileProps) {
  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2">
      <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-hairline/60 bg-surface-2 text-cobalt">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>

      {loading ? (
        <div aria-busy="true" className="space-y-1.5">
          <div className="h-5 w-24 animate-pulse rounded bg-surface-2" />
          <div className="h-3 w-32 animate-pulse rounded bg-inset" />
        </div>
      ) : (
        <div className="min-w-0">
          <p className={`truncate text-lg font-semibold tracking-tight tabular-nums ${valueClassName}`}>{value}</p>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted" title={detail}>{detail}</p>
        </div>
      )}
    </div>
  );
}

/**
 * Top "Resumen" band on the Home dashboard (S11): 6 key-figure tiles rendered
 * inside React Bits MagicBento with the quiet preset (`clickEffect=false`,
 * `enableSpotlight=false`, `spotlightRadius=120`, no stars/tilt/magnetism).
 */
export function HomeBentoSummary({ data }: { data: HomeDashboardData }) {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const navigate = useNavigate();
  const glowColor = useMemo(() => resolveBentoGlow(theme), [theme]);

  const items = useMemo<MagicBentoItem[]>(() => {
    // 1. Net savings this month
    const fin = data.finance;
    const summary = fin.data?.monthly_summary;
    const finReady = !fin.loading && !fin.error && fin.data?.data_sufficient !== false && summary?.data_sufficient;
    const netSavingsDetail =
      finReady && summary
        ? `Tasa de ahorro ${summary.savings_rate_pct.toFixed(1)}%`
        : fin.error
          ? fin.error
          : 'Sin movimientos este mes';
    const netSavingsValue =
      finReady && summary ? (
        formatCents(summary.net_cents, BASE_CURRENCY)
      ) : (
        <MissingValue reason={netSavingsDetail} className="text-sm" />
      );
    const netSavingsTone =
      finReady && summary
        ? summary.net_cents >= 0
          ? 'text-status-good'
          : 'text-status-critical'
        : 'text-ink-muted';

    // 2. Portfolio cost basis (integer cents sum)
    const pos = data.positions;
    const positions = pos.data?.positions ?? [];
    const posReady = !pos.loading && !pos.error && pos.data?.data_sufficient !== false && positions.length > 0;
    let totalCostCents = 0;
    for (const position of positions) {
      totalCostCents += position.cost_basis_mxn_cents;
    }
    const portfolioDetail = posReady
      ? `${positions.length} ${positions.length === 1 ? 'posición abierta' : 'posiciones abiertas'}`
      : pos.error
        ? pos.error
        : 'Sin posiciones abiertas';
    const portfolioValue = posReady ? (
      formatCents(totalCostCents, BASE_CURRENCY)
    ) : (
      <MissingValue reason={portfolioDetail} className="text-sm" />
    );

    // 3. Model signals (#promising vs #discard)
    const sig = data.signals;
    const sigReady = !sig.loading && !sig.error && Boolean(sig.data?.data_sufficient);
    const promisingCount = sig.data?.promising?.length ?? 0;
    const discardCount = sig.data?.discard?.length ?? 0;
    const signalsDetail = sigReady
      ? `${promisingCount} con futuro · ${discardCount} a descartar`
      : sig.error
        ? sig.error
        : 'Sin predicciones activas';
    const signalsValue = sigReady ? (
      <span className="text-sm font-semibold">
        <span className="text-status-good">{promisingCount} compra</span>
        <span className="mx-1.5 text-ink-muted">·</span>
        <span className="text-status-critical">{discardCount} venta</span>
      </span>
    ) : (
      <MissingValue reason={signalsDetail} className="text-sm" />
    );

    // 4. BTC 1d %
    const cry = data.crypto;
    const cryptoItems = cry.data?.items ?? [];
    const btc = cryptoItems.find((item) => item.ticker.toUpperCase().startsWith('BTC')) ?? cryptoItems[0] ?? null;
    const btcReady = !cry.loading && !cry.error && Boolean(cry.data?.data_sufficient) && Boolean(btc);
    const btcChange =
      btcReady && btc ? formatSignedPctString(btc.change_1d_pct) : { text: 'Falta información', tone: 'neutral' as const };
    const btcDetail =
      btcReady && btc
        ? `${btc.ticker} · ${formatDecimalPrice(btc.last_close)}`
        : cry.error
          ? cry.error
          : 'Sin cotización cripto';
    const btcValue =
      btcReady && btc && btc.change_1d_pct != null && btcChange.text !== 'Falta información' ? (
        btcChange.text
      ) : (
        <MissingValue reason={btcDetail} className="text-sm" />
      );

    // 5. News sentiment balance
    const news = data.news;
    const sent = news.data?.sentiment_summary;
    const sentReady = !news.loading && !news.error && Boolean(news.data?.data_sufficient) && Boolean(sent && sent.total > 0);
    const balance = sentReady && sent ? sent.positive - sent.negative : 0;
    const sentDetail =
      sentReady && sent
        ? `${sent.positive} positivas · ${sent.neutral} neutrales · ${sent.negative} negativas (${sent.window_days} d)`
        : news.error
          ? news.error
          : 'Sin noticias recientes';
    const balanceValue = sentReady ? (
      balance > 0 ? (
        `${balance} más ${balance === 1 ? 'positiva' : 'positivas'}`
      ) : balance < 0 ? (
        `${Math.abs(balance)} más ${Math.abs(balance) === 1 ? 'negativa' : 'negativas'}`
      ) : (
        'Equilibrado'
      )
    ) : (
      <MissingValue reason={sentDetail} className="text-sm" />
    );
    const balanceTone = sentReady
      ? balance > 0
        ? 'text-status-good'
        : balance < 0
          ? 'text-status-critical'
          : 'text-cobalt'
      : 'text-ink-muted';

    // 6. Next scheduled job
    const jobs = data.jobs;
    const { soonest } = pickSoonestJob(jobs.data?.jobs ?? []);
    const jobReady = !jobs.loading && !jobs.error && Boolean(jobs.data?.data_sufficient) && Boolean(soonest);
    const jobDetail =
      jobReady && soonest
        ? soonest.label
        : jobs.error
          ? jobs.error
          : 'Sin tareas programadas';
    const jobValue =
      jobReady && soonest ? (
        <RelativeTime iso={soonest.next_run_at} />
      ) : (
        <MissingValue reason={jobDetail} className="text-sm" />
      );

    return [
      {
        id: 'net-savings',
        label: 'Ahorro neto del mes',
        onClick: () => navigate('/finanzas'),
        content: (
          <BentoMetricTile
            icon={<IconWallet aria-hidden="true" size={14} stroke={1.75} />}
            label="Ahorro neto (mes)"
            value={netSavingsValue}
            detail={netSavingsDetail}
            loading={fin.loading}
            valueClassName={netSavingsTone}
          />
        ),
      },
      {
        id: 'portfolio-cost',
        label: 'Costo base del portafolio',
        onClick: () => navigate('/inversiones'),
        content: (
          <BentoMetricTile
            icon={<IconBriefcase aria-hidden="true" size={14} stroke={1.75} />}
            label="Costo base portafolio"
            value={portfolioValue}
            detail={portfolioDetail}
            loading={pos.loading}
            valueClassName={posReady ? 'text-ink' : 'text-ink-muted'}
          />
        ),
      },
      {
        id: 'signals-balance',
        label: 'Señales del modelo',
        onClick: () => navigate('/mercados'),
        content: (
          <BentoMetricTile
            icon={<IconTrendingUp aria-hidden="true" size={14} stroke={1.75} />}
            label="Señales del modelo"
            value={signalsValue}
            detail={signalsDetail}
            loading={sig.loading}
            valueClassName={sigReady ? 'text-ink' : 'text-ink-muted'}
          />
        ),
      },
      {
        id: 'btc-1d',
        label: 'Bitcoin variación 1d',
        onClick: () => navigate('/mercados'),
        content: (
          <BentoMetricTile
            icon={<IconCurrencyBitcoin aria-hidden="true" size={14} stroke={1.75} />}
            label="Bitcoin (1d)"
            value={btcValue}
            detail={btcDetail}
            loading={cry.loading}
            valueClassName={btcReady && btc?.change_1d_pct != null ? toneTextClass(btcChange.tone) : 'text-ink-muted'}
          />
        ),
      },
      {
        id: 'news-sentiment',
        label: 'Balance de sentimiento',
        onClick: () => navigate('/mercados'),
        content: (
          <BentoMetricTile
            icon={<IconNews aria-hidden="true" size={14} stroke={1.75} />}
            label="Sentimiento noticias"
            value={balanceValue}
            detail={sentDetail}
            loading={news.loading}
            valueClassName={balanceTone}
          />
        ),
      },
      {
        id: 'next-job',
        label: 'Próxima tarea programada',
        onClick: () => {
          document.getElementById('next-analysis')?.scrollIntoView?.({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'nearest',
          });
        },
        content: (
          <BentoMetricTile
            icon={<IconClock aria-hidden="true" size={14} stroke={1.75} />}
            label="Próxima tarea"
            value={jobValue}
            detail={jobDetail}
            loading={jobs.loading}
            valueClassName={jobReady ? 'text-beam' : 'text-ink-muted'}
          />
        ),
      },
    ];
  }, [data, navigate, reducedMotion]);

  return (
    <section aria-label="Resumen" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Resumen</h2>
        <span className="text-[11px] text-ink-muted">Indicadores clave en tiempo real</span>
      </div>

      <MagicBento
        items={items}
        columns={6}
        minColumnWidth={205}
        rowHeight={112}
        gap={12}
        radius={14}
        theme={theme}
        glowColor={glowColor}
        textAutoHide={false}
        enableBorderGlow
        enableSpotlight={false}
        spotlightRadius={120}
        enableStars={false}
        enableTilt={false}
        enableMagnetism={false}
        clickEffect={false}
        intro={!reducedMotion}
        disableAnimations={reducedMotion}
      />
    </section>
  );
}
