import { useMemo } from 'react';
import SplitText from '../../components/reactbits/SplitText.tsx';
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

export function HomePage() {
  const formattedDate = useMemo(() => formatSpanishFullDate(), []);

  return (
    <div className="space-y-5">
      <header className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6">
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
      </header>

      <NextAnalysisBanner />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <FinanceSummaryCard />
        <PortfolioSummaryCard />
        <MarketsTodayCard />
        <SignalsSummaryCard className="md:col-span-2 xl:col-span-2" />
        <CryptoSummaryCard />
        <NewsSummaryCard className="md:col-span-2 xl:col-span-2" />
        <TelegramStatusCard className="md:col-span-2 xl:col-span-1" />
      </div>
    </div>
  );
}
