import { useCallback, useMemo, useState } from 'react';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import type { Asset, RiskProfile, RiskProfileScopeType } from '../types.ts';
import { useRiskProfileQuery, useSaveRiskProfileMutation } from './useMarketsApi.ts';

export function useMarketsRiskDraft(selectedAsset: Asset | undefined, selectedTicker: string) {
  const [riskScopeType, setRiskScopeType] = useState<RiskProfileScopeType>('default');
  const [draftState, setDraftState] = useState<{ scopeKey: string; draft: RiskProfile } | null>(null);
  const [riskStatusState, setRiskStatusState] = useState<{ scopeKey: string; message: string } | null>(null);

  const riskScopeValue = useMemo(() => {
    if (riskScopeType === 'ticker') {
      return selectedAsset?.ticker ?? selectedTicker;
    }
    if (riskScopeType === 'asset_class') {
      return selectedAsset?.asset_class?.toLowerCase() ?? '';
    }
    return '';
  }, [riskScopeType, selectedAsset?.asset_class, selectedAsset?.ticker, selectedTicker]);

  const scopeKey = `${riskScopeType}:${riskScopeValue}`;
  const {
    riskProfile,
    loading: riskLoading,
    error: riskError,
    refetch: retryRiskProfile,
  } = useRiskProfileQuery(riskScopeType, riskScopeValue);

  const baseRiskDraft = useMemo(() => {
    if (!riskProfile) return null;
    return riskProfile.is_default && riskScopeType !== 'default'
      ? {
          ...riskProfile.profile,
          name: riskScopeValue || riskScopeType,
          scope_type: riskScopeType,
          scope_value: riskScopeValue,
        }
      : riskProfile.profile;
  }, [riskProfile, riskScopeType, riskScopeValue]);

  const riskDraft = draftState?.scopeKey === scopeKey ? draftState.draft : baseRiskDraft;
  const riskStatus =
    riskStatusState?.scopeKey === scopeKey
      ? riskStatusState.message
      : riskProfile?.is_default && riskScopeType !== 'default'
        ? 'Sin perfil específico; guarda para crearlo.'
        : null;

  const saveRiskProfileMutation = useSaveRiskProfileMutation();
  const riskSaving = saveRiskProfileMutation.isPending;

  const updateRiskDraft = useCallback(
    (field: keyof RiskProfile, value: number | string | boolean) => {
      setDraftState((current) => {
        const source = current?.scopeKey === scopeKey ? current.draft : baseRiskDraft;
        if (!source) return current;
        return { scopeKey, draft: { ...source, [field]: value } };
      });
    },
    [baseRiskDraft, scopeKey],
  );

  const saveRiskProfile = useCallback(async () => {
    if (!riskDraft) return;
    setRiskStatusState(null);
    try {
      await saveRiskProfileMutation.mutateAsync({
        ...riskDraft,
        scope_type: riskScopeType,
        scope_value: riskScopeValue,
      });
      setDraftState(null);
      setRiskStatusState({ scopeKey, message: 'Perfil guardado.' });
    } catch (caught) {
      setRiskStatusState({
        scopeKey,
        message: apiErrorDetail(caught, 'No se pudo guardar.'),
      });
    }
  }, [riskDraft, riskScopeType, riskScopeValue, saveRiskProfileMutation, scopeKey]);

  return {
    riskScopeType,
    setRiskScopeType,
    riskScopeValue,
    riskProfile,
    riskDraft,
    riskStatus,
    riskLoading,
    riskError,
    riskSaving,
    retryRiskProfile,
    updateRiskDraft,
    saveRiskProfile,
  };
}
