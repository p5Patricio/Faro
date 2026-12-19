import type { ReactNode } from 'react';
import { IconAlertTriangle, IconShieldCheck } from '@tabler/icons-react';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { DEFAULT_RISK_PROFILE_LABEL, humanizeReason } from '../format.ts';
import { actionLabel, formatPercent } from '../marketsCopy.ts';
import type { Analysis, RiskProfileResponse } from '../types.ts';
import { MetricLabel, SmallMetric } from './MarketPrimitives.tsx';

export function RiskPanel({
  analysis,
  analysisError,
  riskProfile,
  riskError,
  onRetryAnalysis,
  onRetryRisk,
  onEdit,
}: {
  analysis: Analysis | null;
  analysisError?: string;
  riskProfile: RiskProfileResponse | null;
  riskError?: string | null;
  onRetryAnalysis: () => void;
  onRetryRisk: () => void;
  onEdit?: () => void;
}) {
  const risk = analysis?.risk;
  const blocked = risk?.blocked_reasons ?? [];
  const profileLabel: ReactNode = riskError ? (
    <MissingValue reason={riskError} />
  ) : risk?.profile_source === 'user' ? (
    risk.profile_name || 'usuario'
  ) : riskProfile?.is_default ? (
    DEFAULT_RISK_PROFILE_LABEL
  ) : riskProfile?.profile.name ? (
    riskProfile.profile.name
  ) : (
    <MissingValue />
  );

  const rawBaseSignal = risk?.pre_risk_action ?? analysis?.signal;

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <IconShieldCheck aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
            <h2 className="text-sm font-medium text-ink">Riesgo</h2>
          </div>
          <p className="mt-1 text-xs text-ink-secondary">
            Límites configurados para controlar tu exposición en este activo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {analysis && !analysisError ? (
            blocked.length > 0 ? (
              <span className="rounded-md bg-status-warning/15 px-2 py-1 text-xs text-status-warning">Bloqueada</span>
            ) : (
              <span className="rounded-md bg-status-good/15 px-2 py-1 text-xs text-status-good">Activa</span>
            )
          ) : null}
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              className="rounded-md border border-hairline/70 px-2 py-1 text-xs text-ink-secondary transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-cobalt/50"
            >
              Ajustar
            </button>
          ) : null}
        </div>
      </div>

      {analysisError ? (
        <MissingData reason={analysisError} onRetry={onRetryAnalysis} />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <SmallMetric label={<MetricLabel term="positionSize" />} value={formatPercent(risk?.position_size)} />
            <SmallMetric label={<MetricLabel term="stopLoss" />} value={formatPercent(risk?.stop_loss)} />
            <SmallMetric label={<MetricLabel term="takeProfit" />} value={formatPercent(risk?.take_profit)} />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <SmallMetric label={<MetricLabel term="riskProfile" />} value={profileLabel} />
            <SmallMetric
              label={<MetricLabel term="baseSignal" />}
              value={rawBaseSignal ? actionLabel(rawBaseSignal) : <MissingValue />}
            />
          </div>

          {blocked.length > 0 && (
            <div className="mt-4 space-y-2">
              {blocked.map((reason) => (
                <div key={reason} className="flex items-center gap-2 rounded-lg border border-status-warning/35 bg-status-warning/10 px-3 py-2 text-sm text-ink">
                  <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="shrink-0 text-status-warning" />
                  {humanizeReason(reason)}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {riskError ? (
        <MissingData
          reason={riskError}
          onRetry={onRetryRisk}
          className={analysis && !analysisError ? 'mt-3 py-4' : 'mt-3 py-4'}
        />
      ) : null}
    </section>
  );
}
