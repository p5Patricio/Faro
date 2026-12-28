import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Drawer } from '../../components/ui/Drawer.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { useAssetMemory } from '../../hooks/useAssetMemory.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { AuditPanel } from './components/AuditPanel.tsx';
import { BacktestsPanel } from './components/BacktestsPanel.tsx';
import { CompanyPanel } from './components/CompanyPanel.tsx';
import { DashboardSkeleton } from './components/DashboardSkeleton.tsx';
import { DecisionHero } from './components/DecisionHero.tsx';
import { MarketsToolbar } from './components/MarketsToolbar.tsx';
import { ModelPanel } from './components/ModelPanel.tsx';
import { PricePanel } from './components/PricePanel.tsx';
import { RiskPanel } from './components/RiskPanel.tsx';
import { RiskProfilePanel } from './components/RiskProfilePanel.tsx';
import { SimulationPanel } from './components/SimulationPanel.tsx';
import { SummaryPanel } from './components/SummaryPanel.tsx';
import {
  useAssetsQuery,
  usePersistPaperTradingMutation,
  useSystemHealthQuery,
  useTickerQueries,
} from './hooks/useMarketsApi.ts';
import { useMarketsRiskDraft } from './hooks/useMarketsRiskDraft.ts';
import type { TabKey } from './types.ts';

const TAB_STORAGE_KEY = 'faro:active-tab';
const AUTO_REFRESH_KEY = 'faro:auto-refresh';
const TAB_KEYS: TabKey[] = ['resumen', 'empresa', 'precio', 'riesgo', 'backtests', 'paper', 'auditoria'];

function readTab(): TabKey {
  try {
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY);
    if (stored && (TAB_KEYS as string[]).includes(stored)) return stored as TabKey;
  } catch {
    /* ignore */
  }
  return 'resumen';
}

function readAutoRefresh(): boolean {
  try {
    return window.localStorage.getItem(AUTO_REFRESH_KEY) === '1';
  } catch {
    return false;
  }
}

export function MarketsPage() {
  const [userSelectedTicker, setUserSelectedTicker] = useState('');
  const [debouncedTicker, setDebouncedTicker] = useState('');
  const [paperStatusState, setPaperStatusState] = useState<{ ticker: string; message: string } | null>(null);

  const assetMemory = useAssetMemory();

  const [activeTab, setActiveTab] = useState<TabKey>(readTab);
  const [riskDrawerOpen, setRiskDrawerOpen] = useState(false);
  const editRiskButtonRef = useRef<HTMLButtonElement>(null);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(readAutoRefresh);

  const {
    assets,
    loading: assetsLoading,
    error: assetsError,
    refetch: fetchAssets,
  } = useAssetsQuery();

  const {
    health: systemHealth,
    loading: healthLoading,
    refetch: fetchSystemHealth,
  } = useSystemHealthQuery();

  const selectedTicker = userSelectedTicker || assets[0]?.ticker || '';
  const activeTicker = debouncedTicker || selectedTicker;

  useEffect(() => {
    if (!selectedTicker || selectedTicker === debouncedTicker) {
      return;
    }
    // Debounce ticker switches so arrow-spamming doesn't fire a request per keystroke.
    const timer = window.setTimeout(() => {
      setDebouncedTicker(selectedTicker);
    }, debouncedTicker ? 250 : 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [selectedTicker, debouncedTicker]);

  const {
    prices,
    analysisResponse,
    analystConsensus,
    predictionHistory,
    feedbackSummary,
    operationalAlerts,
    backtests,
    paperTrading,
    paperTradingRuns,
    sectionErrors,
    error,
    loading,
    lastFetchAt,
    refetchAll,
  } = useTickerQueries(activeTicker, autoRefresh);

  const firstLoad = Boolean(activeTicker) && loading && !analysisResponse;

  const changeTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, tab);
    } catch {
      /* storage unavailable — tab just won't persist */
    }
  }, []);

  const toggleAutoRefresh = useCallback(() => {
    setAutoRefresh((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_REFRESH_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const selectedAsset = useMemo(
    () => assets.find((asset) => asset.ticker === selectedTicker),
    [assets, selectedTicker],
  );

  const {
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
  } = useMarketsRiskDraft(selectedAsset, selectedTicker);

  const persistPaperMutation = usePersistPaperTradingMutation();
  const paperSaving = persistPaperMutation.isPending;
  const paperStatus = paperStatusState?.ticker === activeTicker ? paperStatusState.message : null;

  const persistPaperTrading = useCallback(async () => {
    if (!activeTicker || paperSaving) {
      return;
    }
    setPaperStatusState(null);
    try {
      const saved = await persistPaperMutation.mutateAsync(activeTicker);
      setPaperStatusState({
        ticker: activeTicker,
        message: saved.persisted_run_id ? 'Simulación guardada.' : 'Simulación recalculada.',
      });
    } catch (caught) {
      setPaperStatusState({
        ticker: activeTicker,
        message: apiErrorDetail(caught, 'No se pudo guardar la simulación. Inténtalo de nuevo.'),
      });
    }
  }, [activeTicker, paperSaving, persistPaperMutation]);

  const analysis = analysisResponse?.analysis ?? null;
  const activeMinConfidence = riskProfile?.profile.min_confidence_to_trade ?? null;
  const signalHistory = useMemo(
    () => [...predictionHistory].reverse().map((row) => row.action),
    [predictionHistory],
  );
  const chartSignals = useMemo(
    () => predictionHistory.map((row) => ({ timestamp: row.timestamp, action: row.action })),
    [predictionHistory],
  );

  const retryFetch = useCallback(() => {
    if (activeTicker) void refetchAll();
  }, [activeTicker, refetchAll]);

  const priceChart = (
    <PricePanel
      prices={prices}
      ticker={selectedTicker}
      signals={chartSignals}
      error={sectionErrors.prices}
      onRetry={retryFetch}
    />
  );

  const tabOptions: SegmentOption<TabKey>[] = [
    { value: 'resumen', label: 'Resumen' },
    { value: 'empresa', label: 'Empresa' },
    { value: 'precio', label: 'Precio' },
    { value: 'riesgo', label: 'Riesgo' },
    { value: 'backtests', label: 'Backtests', badge: backtests.length || undefined },
    { value: 'paper', label: 'Simulación del modelo' },
    { value: 'auditoria', label: 'Auditoría', badge: predictionHistory.length || undefined },
  ];

  let tabContent: ReactNode;
  if (activeTab === 'resumen') {
    tabContent = (
      <SummaryPanel
        priceChart={priceChart}
        analysis={analysis}
        analysisError={sectionErrors.analysis}
        analystConsensus={analystConsensus}
        analystConsensusError={sectionErrors.analystConsensus}
        riskProfile={riskProfile}
        riskError={riskError}
        onRetry={retryFetch}
        onRetryRisk={retryRiskProfile}
        onEditRisk={() => setRiskDrawerOpen(true)}
      />
    );
  } else if (activeTab === 'empresa') {
    tabContent = <CompanyPanel key={activeTicker} ticker={activeTicker} />;
  } else if (activeTab === 'precio') {
    tabContent = priceChart;
  } else if (activeTab === 'riesgo') {
    tabContent = (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <RiskPanel
          analysis={analysis}
          analysisError={sectionErrors.analysis}
          riskProfile={riskProfile}
          riskError={riskError}
          onRetryAnalysis={retryFetch}
          onRetryRisk={retryRiskProfile}
          onEdit={() => setRiskDrawerOpen(true)}
        />
        <ModelPanel analysis={analysis} error={sectionErrors.analysis} onRetry={retryFetch} />
      </div>
    );
  } else if (activeTab === 'backtests') {
    tabContent = <BacktestsPanel rows={backtests} error={sectionErrors.backtests} onRetry={retryFetch} />;
  } else if (activeTab === 'paper') {
    tabContent = (
      <SimulationPanel
        onPersist={persistPaperTrading}
        paper={paperTrading}
        runs={paperTradingRuns}
        runsError={sectionErrors.paperRuns}
        riskError={riskError}
        onRetryRisk={retryRiskProfile}
        saving={paperSaving}
        status={paperStatus}
        error={sectionErrors.paper}
        onRetry={retryFetch}
      />
    );
  } else {
    tabContent = (
      <AuditPanel
        historyRows={predictionHistory}
        historyError={sectionErrors.history}
        feedbackReport={feedbackSummary}
        feedbackError={sectionErrors.feedback}
        onRetry={retryFetch}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MarketsToolbar
        systemHealth={systemHealth}
        operationalAlerts={operationalAlerts}
        alertsError={sectionErrors.alerts}
        healthLoading={healthLoading}
        onRefreshHealth={fetchSystemHealth}
        onRetryAlerts={retryFetch}
        source={analysisResponse?.source}
        loading={loading}
        lastFetchAt={lastFetchAt}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={toggleAutoRefresh}
        onRefreshData={retryFetch}
        assets={assets}
        assetsLoading={assetsLoading}
        assetsError={assetsError}
        onRetryAssets={() => void fetchAssets()}
        selectedTicker={selectedTicker}
        onSelectTicker={setUserSelectedTicker}
        assetMemory={assetMemory}
      />

        {error && !assetsError ? (
          <div className="rounded-lg border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-sm text-ink">
            {error}
          </div>
        ) : null}

        {assetsError || (!assetsLoading && assets.length === 0) ? null : !selectedTicker || firstLoad ? (
          <DashboardSkeleton />
        ) : (
          <div className={loading ? 'pointer-events-none space-y-5 opacity-60 transition-opacity' : 'space-y-5'}>
            <DecisionHero
              asset={selectedAsset}
              analysis={analysis}
              error={sectionErrors.analysis}
              onRetry={retryFetch}
              minConfidence={activeMinConfidence}
              signalHistory={signalHistory}
              editRiskButtonRef={editRiskButtonRef}
              onEditRisk={() => setRiskDrawerOpen(true)}
            />

            <SegmentedControl
              label="Secciones de evidencia"
              idPrefix="evidencia"
              value={activeTab}
              onChange={changeTab}
              options={tabOptions}
            />

            <div
              role="tabpanel"
              id={`evidencia-panel-${activeTab}`}
              aria-labelledby={`evidencia-tab-${activeTab}`}
              tabIndex={0}
              className="focus-ring touch-target"
            >
              {tabContent}
            </div>
          </div>
        )}

      <Drawer
        open={riskDrawerOpen}
        onClose={() => setRiskDrawerOpen(false)}
        title="Perfil de riesgo"
        returnFocusRef={editRiskButtonRef}
      >
        <RiskProfilePanel
          asset={selectedAsset}
          draft={riskDraft}
          error={riskError}
          loading={riskLoading}
          isDefault={Boolean(riskProfile?.is_default)}
          onChange={updateRiskDraft}
          onRetry={retryRiskProfile}
          onSave={saveRiskProfile}
          onScopeChange={setRiskScopeType}
          saving={riskSaving}
          scopeType={riskScopeType}
          scopeValue={riskScopeValue}
          status={riskStatus}
          bare
        />
      </Drawer>
    </div>
  );
}
