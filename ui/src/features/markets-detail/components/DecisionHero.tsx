import type { RefObject } from 'react';
import {
  IconAdjustmentsHorizontal,
  IconGauge,
  IconShieldCheck,
} from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { DataBadge } from '../../../components/ui/DataBadge.tsx';
import { Gauge as ConfidenceGauge } from '../../../components/ui/Gauge.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { ProbabilityBar } from '../../../components/ui/ProbabilityBar.tsx';
import { SignalSparkline } from '../../../components/ui/SignalSparkline.tsx';
import { InfoLabel } from '../../../components/ui/Tooltip.tsx';
import { hasProbabilities, humanizeReason, signalTone } from '../format.ts';
import { actionLabel, formatPercent, formatReasonChip } from '../marketsCopy.ts';
import type { Analysis, Asset, Signal } from '../types.ts';
import { MetricBox, MetricInline, MetricLabel, SignalIcon } from './MarketPrimitives.tsx';

export function DecisionHero({
  asset,
  analysis,
  error,
  onRetry,
  minConfidence,
  signalHistory,
  editRiskButtonRef,
  onEditRisk,
}: {
  asset?: Asset;
  analysis: Analysis | null;
  error?: string;
  onRetry: () => void;
  minConfidence: number | null;
  signalHistory: Signal[];
  editRiskButtonRef: RefObject<HTMLButtonElement | null>;
  onEditRisk: () => void;
}) {
  if (!analysis || !analysis.signal) {
    return (
      <section className="rounded-lg border border-hairline/70 bg-surface p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm text-ink-secondary">{asset?.name ?? 'Activo seleccionado'}</p>
            <h2 className="font-mono text-2xl font-semibold tracking-normal text-ink">
              {asset?.ticker ?? '...'}
            </h2>
          </div>
        </div>
        <MissingData reason={error ?? 'Sin análisis disponible para este activo.'} onRetry={onRetry} />
      </section>
    );
  }

  const signal = analysis.signal;
  const tone = signalTone(signal);
  const rawReasons = analysis.reasons ?? (analysis.reason ? [analysis.reason] : []);
  const reasons = [...new Set(rawReasons.map(formatReasonChip))];
  const baseSignal = analysis.risk?.pre_risk_action;
  const isUserProfile = analysis.risk?.profile_source === 'user';
  const wasAdjusted = Boolean(baseSignal && baseSignal !== signal);
  const gaugeTone = signal === 'BUY' ? 'emerald' : signal === 'SELL' ? 'red' : 'slate';
  const showProbabilities = hasProbabilities(analysis.probabilities);

  return (
    <section className={`rounded-lg border p-5 ${tone.surface}`}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className={`flex h-12 w-12 items-center justify-center rounded-lg ${tone.iconBg}`}>
              <SignalIcon signal={signal} className={`h-6 w-6 ${tone.icon}`} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm text-ink-secondary">{asset?.name ?? 'Activo seleccionado'}</p>
              <h2 className="font-mono text-2xl font-semibold tracking-normal text-ink">
                {asset?.ticker ?? '...'}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DataBadge
              source="Predicción"
              timestamp={analysis.prediction_timestamp ?? analysis.prediction_created_at ?? null}
              staleAfterHours={72}
              dailyBar={Boolean(analysis.prediction_timestamp)}
            />
            <DataBadge
              source="Modelo"
              timestamp={analysis.model?.trained_at ?? analysis.model?.created_at ?? null}
              staleAfterHours={30 * 24}
            />
          </div>

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div aria-live="polite">
              <p className="text-sm text-ink-secondary">
                <InfoLabel label="Decisión" hint="Señal informativa del modelo hoy: comprar, mantener o vender. No es asesoría de inversión." />
              </p>
              <p className={`text-4xl font-semibold tracking-normal ${tone.text}`}>
                {actionLabel(signal)}
                <span className="sr-only">
                  {' '}
                  para {asset?.ticker ?? 'el activo seleccionado'}, confianza{' '}
                  {formatPercent(analysis.confidence)}
                </span>
              </p>
            </div>
            {baseSignal && baseSignal !== signal ? (
              <MetricInline label={<MetricLabel term="baseSignal" />} value={actionLabel(baseSignal)} />
            ) : null}
            <MetricInline
              label={<InfoLabel label="Horizonte" hint="A cuántos días hacia adelante mira la predicción." />}
              value={analysis.model?.horizon ? `${analysis.model.horizon}d` : <MissingValue />}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ConfidenceGauge
              label="Confianza"
              value={analysis.confidence ?? null}
              threshold={minConfidence}
              tone={gaugeTone}
            />

            {showProbabilities ? (
              <div>
                <p className="mb-1.5 text-xs text-ink-muted">
                  <InfoLabel
                    label="Distribución del modelo"
                    hint="Qué tan probable ve el modelo cada opción: comprar, mantener o vender. Suman 100%."
                  />
                </p>
                <ProbabilityBar probabilities={analysis.probabilities} />
              </div>
            ) : null}
          </div>

          {signalHistory.length > 0 ? <SignalSparkline signals={signalHistory} /> : null}

          {(wasAdjusted || isUserProfile) && (
            <RiskAdjustmentNotice
              baseSignal={baseSignal ?? signal}
              finalSignal={signal}
              profileName={analysis.risk?.profile_name}
              reasons={analysis.risk?.blocked_reasons ?? []}
              userProfile={isUserProfile}
            />
          )}

          {reasons.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {reasons.map((reason) => (
                <span
                  key={reason}
                  className="rounded-md border border-hairline/70 bg-inset px-2 py-1 text-xs text-ink-secondary"
                >
                  {reason}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <MetricBox
            icon={<IconShieldCheck aria-hidden="true" size={16} stroke={1.75} />}
            label={<InfoLabel label="Posición" hint="Proporción de referencia según tu perfil de riesgo (uso informativo, no es asesoría)." />}
            value={formatPercent(analysis.risk?.position_size)}
          />
          <MetricBox
            icon={<IconGauge aria-hidden="true" size={16} stroke={1.75} />}
            label={<MetricLabel term="expectedRisk" />}
            value={formatPercent(analysis.expected_risk ?? null)}
          />
          <WarmTooltip
            content="Editar los límites de riesgo del activo"
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
            className="w-full"
          >
            <button
              ref={editRiskButtonRef}
              type="button"
              onClick={onEditRisk}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-hairline/70 bg-inset px-3 py-2 text-sm text-ink transition hover:bg-surface-2 focus-ring touch-target"
            >
              <IconAdjustmentsHorizontal aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
              Ajustar perfil de riesgo
            </button>
          </WarmTooltip>
        </div>
      </div>
    </section>
  );
}

function RiskAdjustmentNotice({
  baseSignal,
  finalSignal,
  profileName,
  reasons,
  userProfile,
}: {
  baseSignal: Signal;
  finalSignal: Signal;
  profileName?: string | null;
  reasons: string[];
  userProfile: boolean;
}) {
  const adjusted = baseSignal !== finalSignal;
  const title = adjusted
    ? `El modelo arrojó ${actionLabel(baseSignal).toLowerCase()}, pero la señal final es ${actionLabel(finalSignal).toLowerCase()}`
    : `Señal evaluada con el perfil ${profileName ?? 'predeterminado'}`;
  const detail = adjusted
    ? 'Las reglas de riesgo ajustaron la señal final antes de mostrarla. Es solo referencia informativa.'
    : 'La señal informativa respeta los límites del perfil: tamaño máximo, límite de pérdida, meta de ganancia y bloqueos.';

  return (
    <div className="mt-4 rounded-lg border border-cobalt/20 bg-cobalt/10 p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-cobalt">{title}</p>
          <p className="mt-1 max-w-[70ch] text-sm text-cobalt/70">{detail}</p>
        </div>
        <span className="shrink-0 rounded-md bg-inset px-2 py-1 text-xs text-cobalt">
          {userProfile ? `Perfil ${profileName ?? 'usuario'}` : 'Política global'}
        </span>
      </div>

      {reasons.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {reasons.map((reason) => (
            <span key={reason} className="rounded-md border border-cobalt/15 bg-inset px-2 py-1 text-xs text-cobalt/80">
              {humanizeReason(reason)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
