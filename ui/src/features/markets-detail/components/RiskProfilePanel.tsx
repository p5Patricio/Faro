import type { ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconDeviceFloppy } from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import { SkeletonLines } from '../../../components/ui/Skeleton.tsx';
import { DEFAULT_RISK_PROFILE_LABEL, percentInputValue, scopeLabel } from '../format.ts';
import type { Asset, RiskProfile, RiskProfileScopeType } from '../types.ts';
import { MetricLabel } from './MarketPrimitives.tsx';

export function RiskProfilePanel({
  asset,
  draft,
  error,
  loading,
  isDefault,
  onChange,
  onRetry,
  onSave,
  onScopeChange,
  saving,
  scopeType,
  scopeValue,
  status,
  bare = false,
}: {
  asset?: Asset;
  draft: RiskProfile | null;
  error: string | null;
  loading: boolean;
  isDefault: boolean;
  onChange: (field: keyof RiskProfile, value: number | string | boolean) => void;
  onRetry: () => void;
  onSave: () => void;
  onScopeChange: (scopeType: RiskProfileScopeType) => void;
  saving: boolean;
  scopeType: RiskProfileScopeType;
  scopeValue: string;
  status: string | null;
  bare?: boolean;
}) {
  const canUseAssetClass = Boolean(asset?.asset_class);
  const canUseTicker = Boolean(asset?.ticker);
  const Wrapper = bare ? 'div' : 'section';
  const badge = error || !draft ? null : isDefault ? DEFAULT_RISK_PROFILE_LABEL : 'Perfil guardado';

  return (
    <Wrapper className={bare ? '' : 'rounded-lg border border-hairline/70 bg-surface p-4'}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {bare ? null : <IconAdjustmentsHorizontal aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}
          <h2 className={bare ? 'text-xs uppercase tracking-wide text-ink-muted' : 'text-sm font-medium text-ink'}>
            {bare ? 'Alcance y límites' : 'Perfil'}
          </h2>
        </div>
        {badge ? <span className="rounded-md bg-inset px-2 py-1 text-xs text-ink-muted">{badge}</span> : null}
      </div>

      {error || (!loading && !draft) ? (
        <MissingData reason={error ?? 'No se pudo cargar el perfil de riesgo.'} onRetry={onRetry} />
      ) : loading || !draft ? (
        <SkeletonLines rows={4} />
      ) : (
        <div className="space-y-3">
          <div>
            <p className="mb-2 text-xs text-ink-muted">Alcance</p>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-inset p-1">
              <ScopeButton active={scopeType === 'default'} label="General" onClick={() => onScopeChange('default')} />
              <ScopeButton
                active={scopeType === 'asset_class'}
                disabled={!canUseAssetClass}
                label={asset?.asset_class ?? 'Categoría'}
                onClick={() => onScopeChange('asset_class')}
              />
              <ScopeButton
                active={scopeType === 'ticker'}
                disabled={!canUseTicker}
                label={asset?.ticker ?? 'Este activo'}
                onClick={() => onScopeChange('ticker')}
              />
            </div>
            <p className="mt-2 truncate text-xs text-ink-muted">{scopeLabel(scopeType, scopeValue)}</p>
          </div>

          <label className="block text-xs text-ink-muted">
            Nombre
            <input
              type="text"
              value={draft.name}
              onChange={(event) => onChange('name', event.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-hairline/70 bg-inset px-3 text-sm text-ink focus-ring touch-target transition focus:border-cobalt/40"
            />
          </label>

          <PercentField label={<MetricLabel term="positionSize" />} value={draft.max_position_size} onChange={(value) => onChange('max_position_size', value)} />
          <PercentField label={<MetricLabel term="minConfidence" />} value={draft.min_confidence_to_trade} onChange={(value) => onChange('min_confidence_to_trade', value)} />
          <PercentField label={<MetricLabel term="maxRisk" />} value={draft.max_expected_risk} onChange={(value) => onChange('max_expected_risk', value)} />
          <PercentField label={<MetricLabel term="stopLoss" />} value={draft.stop_loss} onChange={(value) => onChange('stop_loss', value)} />
          <PercentField label={<MetricLabel term="takeProfit" />} value={draft.take_profit} onChange={(value) => onChange('take_profit', value)} />

          <div className="flex items-center justify-between gap-3 rounded-lg border border-hairline/70 bg-inset px-3 py-2 text-sm text-ink-secondary">
            <MetricLabel term="allowShort" />
            <input
              type="checkbox"
              aria-label="Permitir ventas en corto"
              checked={draft.allow_short}
              onChange={(event) => onChange('allow_short', event.target.checked)}
              className="h-4 w-4 accent-cobalt"
            />
          </div>

          <WarmTooltip
            content="Guardar límites de riesgo para este alcance"
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
            className="w-full"
          >
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-cobalt/30 bg-cobalt/10 px-3 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconDeviceFloppy aria-hidden="true" size={16} stroke={1.75} />
              {saving ? 'Guardando' : 'Guardar perfil'}
            </button>
          </WarmTooltip>
        </div>
      )}

      {status && !error && <p className="mt-3 text-sm text-ink-secondary">{status}</p>}
    </Wrapper>
  );
}

function ScopeButton({
  active,
  disabled,
  label,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-8 min-w-0 truncate rounded-md px-2 text-xs transition ${
        active ? 'bg-cobalt/15 text-cobalt' : 'text-ink-muted hover:text-ink'
      } disabled:cursor-not-allowed disabled:opacity-40`}
      title={label}
    >
      {label}
    </button>
  );
}

function PercentField({ label, value, onChange }: { label: ReactNode; value: number; onChange: (value: number) => void }) {
  return (
    <div className="grid grid-cols-[1fr_84px] items-center gap-3 text-xs text-ink-muted">
      <div>{label}</div>
      <span className="relative">
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          value={percentInputValue(value)}
          onChange={(event) => onChange(Number(event.target.value || 0) / 100)}
          className="h-9 w-full rounded-lg border border-hairline/70 bg-inset pl-3 pr-7 text-right text-sm text-ink focus-ring touch-target transition focus:border-cobalt/40"
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-ink-muted">%</span>
      </span>
    </div>
  );
}
