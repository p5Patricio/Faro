import { useMemo } from 'react';
import SplitText from '../../components/reactbits/SplitText.tsx';
import { RequiresAttentionCard } from './attention/RequiresAttentionCard.tsx';
import { HomeBentoSummary } from './components/HomeBentoSummary.tsx';
import {
  CryptoSummaryCard,
  FinanceSummaryCard,
  MarketsTodayCard,
  NewsSummaryCard,
  PortfolioSummaryCard,
  SignalsSummaryCard,
  TelegramStatusCard,
} from './components/HomeCards.tsx';
import { NextAnalysisBanner } from './components/NextAnalysisBanner.tsx';
import { formatSpanishFullDate } from './format.ts';
import { useHomeDashboardData } from './hooks/useHomeDashboardData.ts';

export function HomePage() {
  const formattedDate = useMemo(() => formatSpanishFullDate(), []);
  const dashboard = useHomeDashboardData();

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-stretch">
        <header className="flex flex-col justify-between rounded-xl border border-hairline/70 bg-surface/90 p-5 backdrop-blur-sm md:p-6 xl:col-span-4">
          <div>
            <SplitText
              text="¡Hola, Patricio!"
              tag="h1"
              splitType="chars"
              trigger="load"
              effect="rise"
              from={{ opacity: 0, y: 12 }}
              to={{ opacity: 1, y: 0 }}
              delay={25}
              duration={0.5}
              textAlign="left"
              className="font-display text-2xl font-semibold tracking-tight text-ink md:text-3xl"
            />
            <p className="mt-1 text-sm text-ink-secondary">{formattedDate}</p>
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            Panorama operativo de tus finanzas, portafolio, señales y noticias del mercado.
          </p>
        </header>

        <NextAnalysisBanner
          resource={dashboard.jobs}
          className="xl:col-span-8"
        />
      </div>

      <HomeBentoSummary data={dashboard} />

      <RequiresAttentionCard />

      <div className="columns-1 gap-4 md:columns-2 xl:columns-3 2xl:columns-4">
        <div className="mb-4 break-inside-avoid">
          <FinanceSummaryCard resource={dashboard.finance} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <PortfolioSummaryCard resource={dashboard.positions} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <SignalsSummaryCard resource={dashboard.signals} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <CryptoSummaryCard resource={dashboard.crypto} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <NewsSummaryCard resource={dashboard.news} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <MarketsTodayCard resource={dashboard.markets} />
        </div>
        <div className="mb-4 break-inside-avoid">
          <TelegramStatusCard resource={dashboard.telegram} />
        </div>
      </div>
    </div>
  );
}
