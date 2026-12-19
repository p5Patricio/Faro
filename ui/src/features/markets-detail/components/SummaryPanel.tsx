import type { ReactNode } from 'react';
import type { Analysis, AnalystConsensusResponse, RiskProfileResponse } from '../types.ts';
import { AnalystConsensusPanel } from './AnalystConsensusPanel.tsx';
import { ModelPanel } from './ModelPanel.tsx';
import { RiskPanel } from './RiskPanel.tsx';

export function SummaryPanel({
  priceChart,
  analysis,
  analysisError,
  analystConsensus,
  analystConsensusError,
  riskProfile,
  riskError,
  onRetry,
  onRetryRisk,
  onEditRisk,
}: {
  priceChart: ReactNode;
  analysis: Analysis | null;
  analysisError?: string;
  analystConsensus: AnalystConsensusResponse | null;
  analystConsensusError?: string;
  riskProfile: RiskProfileResponse | null;
  riskError?: string | null;
  onRetry: () => void;
  onRetryRisk: () => void;
  onEditRisk: () => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
      {priceChart}
      <div className="space-y-5">
        <ModelPanel analysis={analysis} error={analysisError} onRetry={onRetry} />
        <AnalystConsensusPanel
          consensus={analystConsensus}
          error={analystConsensusError}
          onRetry={onRetry}
        />
        <RiskPanel
          analysis={analysis}
          analysisError={analysisError}
          riskProfile={riskProfile}
          riskError={riskError}
          onRetryAnalysis={onRetry}
          onRetryRisk={onRetryRisk}
          onEdit={onEditRisk}
        />
      </div>
    </div>
  );
}
