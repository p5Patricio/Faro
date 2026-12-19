import { useMemo } from 'react';
import { IconExternalLink, IconNews } from '@tabler/icons-react';
import { StackedBarChart } from '../../../../components/charts/StackedBarChart.tsx';
import { Tooltip } from '../../../../components/ui/Tooltip.tsx';
import { formatRelativeTimeEs, normalizeHeadline, safeExternalUrl } from '../../format.ts';
import { useHomeResource, type HomeResourceState } from '../../hooks/useHomeResource.ts';
import type { NewsItem, NewsResponse } from '../../types.ts';
import { DashboardCard } from '../DashboardCard.tsx';

const SENTIMENT_TOOLTIP = 'Calculado automáticamente a partir del titular; puede equivocarse';

interface GroupedNewsItem {
  key: string;
  headline: string;
  tickers: string[];
  sources: string[];
  url: string | null;
  published_at: string | null;
  sentiment_label: string | null;
}

function groupNewsItems(items: NewsItem[]): GroupedNewsItem[] {
  const byKey = new Map<string, GroupedNewsItem>();
  const sourceKeys = new Map<string, Set<string>>();
  const tickerKeys = new Map<string, Set<string>>();

  for (const item of items) {
    const cleanHeadline = item.headline.trim();
    const key = normalizeHeadline(cleanHeadline);
    if (!key) continue;

    const candidateUrl = safeExternalUrl(item.url);
    const candidateTickers = item.tickers && item.tickers.length > 0 ? item.tickers : item.ticker ? [item.ticker] : [];
    const candidateSources = item.sources && item.sources.length > 0 ? item.sources : item.source ? [item.source] : [];

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        key,
        headline: cleanHeadline,
        tickers: [],
        sources: [],
        url: candidateUrl,
        published_at: item.published_at,
        sentiment_label: item.sentiment_label,
      };
      byKey.set(key, entry);
      sourceKeys.set(key, new Set());
      tickerKeys.set(key, new Set());
    } else {
      if (!entry.url && candidateUrl) entry.url = candidateUrl;
      if (!entry.sentiment_label && item.sentiment_label) entry.sentiment_label = item.sentiment_label;
      if (item.published_at && (!entry.published_at || Date.parse(item.published_at) > Date.parse(entry.published_at))) {
        entry.published_at = item.published_at;
      }
    }

    const seenTickers = tickerKeys.get(key)!;
    for (const rawTicker of candidateTickers) {
      const normalized = rawTicker.trim().toUpperCase();
      if (normalized && !seenTickers.has(normalized)) {
        seenTickers.add(normalized);
        entry.tickers.push(normalized);
      }
    }

    const seenSources = sourceKeys.get(key)!;
    for (const rawSource of candidateSources) {
      const trimmed = rawSource.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !seenSources.has(lower)) {
        seenSources.add(lower);
        entry.sources.push(trimmed);
      }
    }
  }

  return Array.from(byKey.values());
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
  const groupedItems = useMemo(() => groupNewsItems(data?.items ?? []).slice(0, 8), [data?.items]);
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
            {groupedItems.map((item) => {
              const chip = sentimentMeta(item.sentiment_label);
              return (
                <li
                  key={item.key}
                  className="rounded-lg border border-hairline/40 bg-surface-2/45 px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {item.url ? (
                        <a
                          href={item.url}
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
                        <span className="font-medium text-ink-secondary">{item.tickers.join(', ')}</span>
                        {item.sources.length > 0 ? ` · ${item.sources.join(', ')}` : ''} ·{' '}
                        {formatRelativeTimeEs(item.published_at)}
                      </p>
                    </div>
                    <Tooltip content={SENTIMENT_TOOLTIP} className="shrink-0">
                      <span
                        tabIndex={0}
                        className={`inline-flex cursor-help rounded px-1.5 py-0.5 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 ${chip.className}`}
                      >
                        {chip.text}
                      </span>
                    </Tooltip>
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
