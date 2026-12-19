import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import axios from 'axios';
import {
  IconActivity,
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconBrain,
  IconChartBar,
  IconChevronDown,
  IconCircleCheck,
  IconCircleMinus,
  IconClockHour3,
  IconCoin,
  IconDeviceFloppy,
  IconGauge,
  IconHistory,
  IconInbox,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconShieldCheck,
  IconTrendingDown,
  IconTrendingUp,
  IconUsers,
} from '@tabler/icons-react';
import WarmTooltip from '../../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import type { PricePoint } from '../../components/FinancialChart';
import { AssetSwitcher, Watchlist } from '../../components/AssetSwitcher.tsx';
import { useAssetMemory } from '../../hooks/useAssetMemory.ts';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { MissingData, MissingValue } from '../../components/ui/MissingData.tsx';
import { SkeletonLines, SkeletonMetrics, SkeletonTable } from '../../components/ui/Skeleton.tsx';
import { SegmentedControl, type SegmentOption } from '../../components/ui/SegmentedControl.tsx';
import { Gauge as ConfidenceGauge } from '../../components/ui/Gauge.tsx';
import { ProbabilityBar } from '../../components/ui/ProbabilityBar.tsx';
import { SignalSparkline } from '../../components/ui/SignalSparkline.tsx';
import { Drawer } from '../../components/ui/Drawer.tsx';
import { Popover } from '../../components/ui/Popover.tsx';
import { DataTable } from '../../components/ui/DataTable.tsx';
import { InfoLabel } from '../../components/ui/Tooltip.tsx';
import {
  METRIC_COPY,
  actionLabel,
  formatCostPercent,
  formatPercent,
  paperTradingNote,
  positionLabel,
} from './marketsCopy.ts';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';

const FinancialChart = lazy(() =>
  import('../../components/FinancialChart').then((module) => ({ default: module.FinancialChart })),
);
const EquityCurveChart = lazy(() =>
  import('../../components/EquityCurveChart').then((module) => ({ default: module.EquityCurveChart })),
);

type Signal = 'BUY' | 'SELL' | 'HOLD' | string;
type RiskProfileScopeType = 'default' | 'asset_class' | 'ticker';

interface Asset {
  id: string;
  ticker: string;
  name?: string;
  asset_class?: string;
}

interface RiskMetadata {
  position_size?: number;
  stop_loss?: number | null;
  take_profit?: number | null;
  blocked_reasons?: string[];
  pre_risk_action?: Signal | null;
  profile_source?: string | null;
  profile_name?: string | null;
}

interface ModelMetadata {
  name?: string;
  version?: string;
  run_id?: string;
  feature_set?: string;
  label_method?: string;
  horizon?: number;
}

interface FeedbackMetadata {
  actual_label?: string | null;
  is_correct?: boolean | null;
  outcome_return?: number | null;
}

interface Analysis {
  signal: Signal;
  confidence: number;
  reason?: string;
  reasons?: string[];
  probabilities?: Record<string, number>;
  model?: ModelMetadata;
  risk?: RiskMetadata;
  feedback?: FeedbackMetadata;
  indicators?: {
    rsi?: number | null;
    close?: number | null;
    sma_20?: number | null;
  };
  prediction_timestamp?: string;
  expected_return?: number | null;
  expected_risk?: number | null;
}

interface AnalysisResponse {
  ticker: string;
  timestamp: string;
  source?: 'prediction' | 'fallback_indicators' | string;
  analysis: Analysis;
}

interface AnalystConsensusResponse {
  ticker: string;
  source: string;
  recommendation_key: string;
  recommendation_mean: number;
  analyst_count: number;
  strong_buy: number;
  buy: number;
  hold: number;
  sell: number;
  strong_sell: number;
  target_mean: number;
  target_median: number;
  target_high: number;
  target_low: number;
  fetched_at?: string | null;
}

interface PredictionAuditRow {
  prediction_id?: number;
  timestamp?: string;
  created_at?: string;
  action: Signal;
  confidence?: number | null;
  probabilities?: Record<string, number>;
  expected_return?: number | null;
  expected_risk?: number | null;
  model?: ModelMetadata;
  risk?: RiskMetadata;
  feedback?: FeedbackMetadata;
}

interface FeedbackSummaryResponse {
  summary: {
    evaluated_predictions?: number;
    accuracy?: number | null;
    mean_confidence?: number | null;
    mean_outcome_return?: number | null;
    total_outcome_return?: number | null;
  };
  by_action: FeedbackGroupRow[];
  by_confidence_bucket: FeedbackGroupRow[];
}

interface FeedbackGroupRow {
  action?: Signal | null;
  bucket?: string | null;
  count?: number;
  accuracy?: number | null;
  mean_confidence?: number | null;
  mean_outcome_return?: number | null;
  total_outcome_return?: number | null;
}

interface SystemHealthResponse {
  status: 'ok' | 'degraded' | string;
  environment: string;
  timestamp: string;
  checks: Record<string, { status?: string; reason?: string; missing?: string[] }>;
}

interface OperationalAlertsResponse {
  ticker: string;
  status: 'ok' | 'info' | 'warning' | 'critical' | string;
  timestamp: string;
  alerts: OperationalAlert[];
}

interface OperationalAlert {
  severity: 'info' | 'warning' | 'critical' | string;
  code: string;
  message: string;
  details?: Record<string, string | number | boolean | null>;
}

interface BacktestSummaryRow {
  id?: string;
  name?: string;
  started_at?: string | null;
  ended_at?: string | null;
  created_at?: string | null;
  metrics?: {
    total_return?: number | null;
    max_drawdown?: number | null;
    profit_factor?: number | null;
    active_trade_count?: number | null;
    trade_count?: number | null;
    win_rate?: number | null;
    exposure?: number | null;
    final_equity?: number | null;
  };
  model?: ModelMetadata;
}

interface PaperTradingTimelineRow {
  timestamp?: string;
  action?: Signal;
  confidence?: number | null;
  price?: number | null;
  mark_return?: number | null;
  exposure?: number | null;
  exposure_delta?: number | null;
  cost?: number | null;
  equity?: number | null;
  position_state?: 'LONG' | 'SHORT' | 'FLAT' | string;
}

interface PaperTradingResponse {
  ticker: string;
  timestamp: string;
  persisted_run_id?: string | null;
  metrics: {
    initial_capital?: number;
    final_equity?: number;
    total_return?: number;
    max_drawdown?: number;
    signal_count?: number;
    trade_count?: number;
    active_signal_count?: number;
    average_abs_exposure?: number;
    open_exposure?: number;
    open_position?: 'LONG' | 'SHORT' | 'FLAT' | string;
    last_price?: number | null;
    profit_factor?: number | null;
    fee_bps?: number;
    slippage_bps?: number;
    allow_short?: boolean;
  };
  timeline: PaperTradingTimelineRow[];
}

interface PaperTradingRunRow {
  id?: string;
  name?: string;
  started_at?: string | null;
  ended_at?: string | null;
  created_at?: string | null;
  metrics?: PaperTradingResponse['metrics'];
  params?: {
    initial_capital?: number;
    default_position_size?: number;
    fee_bps?: number;
    slippage_bps?: number;
    allow_short?: boolean;
    model_name?: string | null;
    model_version?: string | null;
  };
  model?: ModelMetadata;
}

interface RiskProfile {
  name: string;
  scope_type?: RiskProfileScopeType | string;
  scope_value?: string;
  max_position_size: number;
  min_confidence_to_trade: number;
  max_expected_risk: number;
  stop_loss: number;
  take_profit: number;
  allow_short: boolean;
}

interface RiskProfileResponse {
  source: 'default' | 'user' | string;
  is_default?: boolean;
  profile: RiskProfile;
}

type TabKey = 'resumen' | 'precio' | 'riesgo' | 'backtests' | 'paper' | 'auditoria';

const TAB_STORAGE_KEY = 'faro:active-tab';
const AUTO_REFRESH_KEY = 'faro:auto-refresh';
const AUTO_REFRESH_MS = 60_000;
const TAB_KEYS: TabKey[] = ['resumen', 'precio', 'riesgo', 'backtests', 'paper', 'auditoria'];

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

const DEFAULT_RISK_PROFILE_LABEL = 'Perfil predeterminado (aún no guardas uno)';

export function MarketsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [selectedTicker, setSelectedTicker] = useState('');
  const [prices, setPrices] = useState<PricePoint[]>([]);
  const [analysisResponse, setAnalysisResponse] = useState<AnalysisResponse | null>(null);
  const [analystConsensus, setAnalystConsensus] = useState<AnalystConsensusResponse | null>(null);
  const [predictionHistory, setPredictionHistory] = useState<PredictionAuditRow[]>([]);
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackSummaryResponse | null>(null);
  const [backtests, setBacktests] = useState<BacktestSummaryRow[]>([]);
  const [paperTrading, setPaperTrading] = useState<PaperTradingResponse | null>(null);
  const [paperTradingRuns, setPaperTradingRuns] = useState<PaperTradingRunRow[]>([]);
  const [operationalAlerts, setOperationalAlerts] = useState<OperationalAlertsResponse | null>(null);
  const [paperSaving, setPaperSaving] = useState(false);
  const [paperStatus, setPaperStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sectionErrors, setSectionErrors] = useState<Record<string, string>>({});
  const [systemHealth, setSystemHealth] = useState<SystemHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [riskProfile, setRiskProfile] = useState<RiskProfileResponse | null>(null);
  const [riskDraft, setRiskDraft] = useState<RiskProfile | null>(null);
  const [riskLoading, setRiskLoading] = useState(true);
  const [riskError, setRiskError] = useState<string | null>(null);
  const [riskScopeType, setRiskScopeType] = useState<RiskProfileScopeType>('default');
  const [riskStatus, setRiskStatus] = useState<string | null>(null);
  const [riskSaving, setRiskSaving] = useState(false);

  const assetMemory = useAssetMemory();
  const firstLoad = loading && !analysisResponse;

  const [activeTab, setActiveTab] = useState<TabKey>(readTab);
  const [riskDrawerOpen, setRiskDrawerOpen] = useState(false);
  const editRiskButtonRef = useRef<HTMLButtonElement>(null);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(readAutoRefresh);
  const [lastFetchAt, setLastFetchAt] = useState<number | null>(null);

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

  const riskScopeValue = useMemo(() => {
    if (riskScopeType === 'ticker') {
      return selectedAsset?.ticker ?? selectedTicker;
    }
    if (riskScopeType === 'asset_class') {
      return selectedAsset?.asset_class?.toLowerCase() ?? '';
    }
    return '';
  }, [riskScopeType, selectedAsset?.asset_class, selectedAsset?.ticker, selectedTicker]);

  const fetchAssets = useCallback(async () => {
    setAssetsLoading(true);
    setAssetsError(null);
    try {
      const response = await axios.get<Asset[]>(`${API_BASE_URL}/assets`);
      setAssets(response.data);
      setSelectedTicker((currentTicker) => currentTicker || response.data[0]?.ticker || '');
    } catch (caught) {
      setAssetsError(apiErrorDetail(caught, 'No se pudieron cargar los activos.'));
    } finally {
      setAssetsLoading(false);
    }
  }, []);

  const fetchData = useCallback(async (ticker: string) => {
    setLoading(true);
    setError(null);
    const errors: Record<string, string> = {};
    const get = async <T,>(section: string, url: string, fallback: T, fallbackError: string): Promise<T> => {
      try {
        const response = await axios.get<T>(url);
        return response.data;
      } catch (caught) {
        errors[section] = apiErrorDetail(caught, fallbackError);
        return fallback;
      }
    };
    try {
      const [
        pricesData,
        analysisData,
        analystConsensusData,
        historyData,
        feedbackData,
        alertsData,
        backtestsData,
        paperData,
        paperRunsData,
      ] = await Promise.all([
        get<PricePoint[]>('prices', `${API_BASE_URL}/prices/${ticker}?limit=240`, [], 'No se pudo cargar el histórico de precio.'),
        get<AnalysisResponse | null>('analysis', `${API_BASE_URL}/analysis/${ticker}`, null, 'No se pudo cargar el análisis.'),
        get<AnalystConsensusResponse | null>('analystConsensus', `${API_BASE_URL}/analyst-consensus/${ticker}`, null, 'No se pudo cargar el consenso de analistas.'),
        get<PredictionAuditRow[]>('history', `${API_BASE_URL}/predictions/${ticker}?limit=8`, [], 'No se pudo cargar el historial.'),
        get<FeedbackSummaryResponse | null>('feedback', `${API_BASE_URL}/feedback/${ticker}?limit=250`, null, 'No se pudo cargar el feedback.'),
        get<OperationalAlertsResponse | null>('alerts', `${API_BASE_URL}/alerts/${ticker}`, null, 'No se pudieron cargar las alertas.'),
        get<BacktestSummaryRow[]>('backtests', `${API_BASE_URL}/backtests/${ticker}?limit=5`, [], 'No se pudieron cargar los backtests.'),
        get<PaperTradingResponse | null>('paper', `${API_BASE_URL}/paper-trading/${ticker}?limit=250`, null, 'No se pudo cargar la simulación.'),
        get<PaperTradingRunRow[]>('paperRuns', `${API_BASE_URL}/paper-trading-runs/${ticker}?limit=8`, [], 'No se pudieron cargar las simulaciones guardadas.'),
      ]);
      setPrices(pricesData);
      setAnalysisResponse(analysisData);
      setAnalystConsensus(analystConsensusData);
      setPredictionHistory(historyData);
      setFeedbackSummary(feedbackData);
      setOperationalAlerts(alertsData);
      setBacktests(backtestsData);
      setPaperTrading(paperData);
      setPaperTradingRuns(paperRunsData);
      setPaperStatus(null);
      setSectionErrors(errors);
      if (errors.analysis && errors.prices) {
        setError(errors.prices);
      }
    } finally {
      setLoading(false);
      setLastFetchAt(Date.now());
    }
  }, []);

  const fetchSystemHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const response = await axios.get<SystemHealthResponse>(`${API_BASE_URL}/health`);
      setSystemHealth(response.data);
    } catch {
      setSystemHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const persistPaperTrading = useCallback(async () => {
    if (!selectedTicker || paperSaving) {
      return;
    }
    setPaperSaving(true);
    setPaperStatus(null);
    try {
      const response = await axios.get<PaperTradingResponse>(
        `${API_BASE_URL}/paper-trading/${selectedTicker}?limit=250&persist=true`,
      );
      setPaperTrading(response.data);
      const runsResponse = await axios.get<PaperTradingRunRow[]>(
        `${API_BASE_URL}/paper-trading-runs/${selectedTicker}?limit=8`,
      );
      setPaperTradingRuns(runsResponse.data);
      setPaperStatus(response.data.persisted_run_id ? 'Simulación guardada.' : 'Simulación recalculada.');
    } catch (caught) {
      setPaperStatus(apiErrorDetail(caught, 'No se pudo guardar la simulación. Inténtalo de nuevo.'));
    } finally {
      setPaperSaving(false);
    }
  }, [paperSaving, selectedTicker]);

  const fetchRiskProfile = useCallback(async (scopeType: RiskProfileScopeType, scopeValue: string) => {
    setRiskLoading(true);
    setRiskError(null);
    const params = new URLSearchParams({ scope_type: scopeType });
    if (scopeValue) {
      params.set('scope_value', scopeValue);
    }
    try {
      const response = await axios.get<RiskProfileResponse>(`${API_BASE_URL}/risk-profile?${params}`);
      const isDefault = response.data.is_default ?? response.data.source === 'default';
      const normalized: RiskProfileResponse = { ...response.data, is_default: isDefault };
      const profile =
        isDefault && scopeType !== 'default'
          ? { ...response.data.profile, name: scopeValue || scopeType, scope_type: scopeType, scope_value: scopeValue }
          : response.data.profile;
      setRiskProfile(normalized);
      setRiskDraft(profile);
      setRiskStatus(
        isDefault && scopeType !== 'default'
          ? 'Sin perfil específico; guarda para crearlo.'
          : null,
      );
    } catch (caught) {
      setRiskProfile(null);
      setRiskDraft(null);
      setRiskError(apiErrorDetail(caught, 'No se pudo cargar el perfil de riesgo.'));
      setRiskStatus(null);
    } finally {
      setRiskLoading(false);
    }
  }, []);

  const updateRiskDraft = useCallback((field: keyof RiskProfile, value: number | string | boolean) => {
    setRiskDraft((current) => (current ? { ...current, [field]: value } : current));
  }, []);

  const saveRiskProfile = useCallback(async () => {
    if (!riskDraft) return;
    setRiskSaving(true);
    setRiskStatus(null);
    try {
      const payload = { ...riskDraft, scope_type: riskScopeType, scope_value: riskScopeValue };
      const response = await axios.put<RiskProfileResponse>(`${API_BASE_URL}/risk-profile`, payload);
      const isDefault = response.data.is_default ?? response.data.source === 'default';
      setRiskProfile({ ...response.data, is_default: isDefault });
      setRiskDraft(response.data.profile);
      setRiskError(null);
      setRiskStatus('Perfil guardado.');
    } catch (caught) {
      setRiskStatus(apiErrorDetail(caught, 'No se pudo guardar.'));
    } finally {
      setRiskSaving(false);
    }
  }, [riskDraft, riskScopeType, riskScopeValue]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) {
        void fetchAssets();
        void fetchSystemHealth();
      }
    });

    return () => {
      disposed = true;
    };
  }, [fetchAssets, fetchSystemHealth]);

  useEffect(() => {
    if (!selectedTicker) {
      return;
    }

    // Debounce so arrow-spamming the switcher doesn't fire a request per keystroke.
    const timer = window.setTimeout(() => {
      void fetchData(selectedTicker);
    }, 250);

    return () => {
      window.clearTimeout(timer);
    };
  }, [fetchData, selectedTicker]);

  useEffect(() => {
    if (!autoRefresh || !selectedTicker) return;
    const id = window.setInterval(() => {
      void fetchData(selectedTicker);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [autoRefresh, selectedTicker, fetchData]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) {
        void fetchRiskProfile(riskScopeType, riskScopeValue);
      }
    });

    return () => {
      disposed = true;
    };
  }, [fetchRiskProfile, riskScopeType, riskScopeValue]);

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
    if (selectedTicker) void fetchData(selectedTicker);
  }, [fetchData, selectedTicker]);

  const retryRiskProfile = useCallback(() => {
    void fetchRiskProfile(riskScopeType, riskScopeValue);
  }, [fetchRiskProfile, riskScopeType, riskScopeValue]);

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
    { value: 'precio', label: 'Precio' },
    { value: 'riesgo', label: 'Riesgo' },
    { value: 'backtests', label: 'Backtests', badge: backtests.length || undefined },
    { value: 'paper', label: 'Simulación' },
    { value: 'auditoria', label: 'Auditoría', badge: predictionHistory.length || undefined },
  ];

  let tabContent: ReactNode;
  if (activeTab === 'resumen') {
    tabContent = (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        {priceChart}
        <div className="space-y-5">
          <ModelPanel analysis={analysis} error={sectionErrors.analysis} onRetry={retryFetch} />
          <AnalystConsensusPanel
            consensus={analystConsensus}
            error={sectionErrors.analystConsensus}
            onRetry={retryFetch}
          />
          <RiskPanel
            analysis={analysis}
            analysisError={sectionErrors.analysis}
            riskProfile={riskProfile}
            riskError={riskError}
            onRetryAnalysis={retryFetch}
            onRetryRisk={retryRiskProfile}
            onEdit={() => setRiskDrawerOpen(true)}
          />
        </div>
      </div>
    );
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
    tabContent = <BacktestPanel rows={backtests} error={sectionErrors.backtests} onRetry={retryFetch} />;
  } else if (activeTab === 'paper') {
    tabContent = (
      <PaperTradingPanel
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
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
        <PredictionHistoryPanel rows={predictionHistory} error={sectionErrors.history} onRetry={retryFetch} />
        <FeedbackQualityPanel report={feedbackSummary} error={sectionErrors.feedback} onRetry={retryFetch} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-normal text-ink">Mercados</h1>
          <p className="text-xs text-ink-secondary">Decisiones de mercado con riesgo visible</p>
        </div>

        <div className="flex items-center gap-2">
          <SystemStatusButton
            health={systemHealth}
            alerts={operationalAlerts}
            alertsError={sectionErrors.alerts}
            onRetryAlerts={retryFetch}
            loading={healthLoading}
            onRefresh={fetchSystemHealth}
          />
          <StatusPill source={analysisResponse?.source} loading={loading} />
          {lastFetchAt ? (
            <span className="hidden text-xs text-ink-muted md:inline">
              <RelativeTime since={lastFetchAt} />
            </span>
          ) : null}
          <IconButton
            onClick={toggleAutoRefresh}
            aria-pressed={autoRefresh}
            className={
              autoRefresh
                ? 'border-cobalt/50 bg-cobalt/15 text-cobalt hover:border-cobalt/50 hover:text-cobalt'
                : 'border-hairline/70 bg-surface-2 text-ink-secondary hover:border-cobalt/50 hover:bg-inset hover:text-ink'
            }
            aria-label={autoRefresh ? 'Desactivar auto-actualización' : 'Activar auto-actualización cada 60s'}
            tooltip={autoRefresh ? 'Pausar actualización automática (60 s)' : 'Actualizar automáticamente cada 60 s'}
            side="bottom"
            icon={
              autoRefresh ? (
                <IconPlayerPause aria-hidden="true" size={16} stroke={1.75} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={16} stroke={1.75} />
              )
            }
          />
          <IconButton
            onClick={() => selectedTicker && fetchData(selectedTicker)}
            className="border-hairline/70 bg-surface-2 text-ink hover:border-cobalt/50 hover:bg-inset hover:text-cobalt"
            aria-label="Actualizar datos ahora"
            tooltip="Actualizar datos del activo"
            side="bottom"
            icon={<IconRefresh aria-hidden="true" size={16} stroke={1.75} className={loading ? 'animate-spin' : ''} />}
          />
        </div>
      </div>

      <SourceRibbon source={analysisResponse?.source} />

      {assetsError ? (
        <MissingData reason={assetsError} onRetry={() => void fetchAssets()} className="py-4" />
      ) : assetsLoading ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="w-full shrink-0 sm:w-80">
            <p className="rounded-lg border border-hairline/70 bg-inset px-3 py-2.5 text-sm text-ink-muted">
              Cargando activos…
            </p>
          </div>
        </div>
      ) : assets.length === 0 ? (
        <MissingData reason="No hay activos disponibles." onRetry={() => void fetchAssets()} className="py-4" />
      ) : (
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="w-full shrink-0 sm:w-80">
              <AssetSwitcher
                assets={assets}
                selectedTicker={selectedTicker}
                onSelect={setSelectedTicker}
                memory={assetMemory}
              />
            </div>
            <span className="shrink-0 text-xs text-ink-muted">{assets.length} activos</span>
          </div>

          <div className="min-w-0 flex-1">
            <Watchlist
              assets={assets}
              selectedTicker={selectedTicker}
              onSelect={setSelectedTicker}
              memory={assetMemory}
            />
          </div>
        </div>
      )}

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
              className="focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/40"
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

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando panel">
      <section className="rounded-lg border border-hairline/70 bg-surface p-5">
        <SkeletonLines rows={2} className="w-64" />
        <div className="mt-4 flex flex-wrap gap-6">
          <SkeletonLines rows={2} className="w-24" />
          <SkeletonLines rows={2} className="w-24" />
          <SkeletonLines rows={2} className="w-24" />
        </div>
      </section>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="rounded-lg border border-hairline/70 bg-surface p-4">
          <SkeletonLines rows={1} className="mb-4 w-28" />
          <div className="h-[420px] rounded-lg border border-hairline/60 bg-inset" />
        </section>
        <div className="space-y-5">
          <section className="rounded-lg border border-hairline/70 bg-surface p-4">
            <SkeletonMetrics count={4} />
          </section>
          <section className="rounded-lg border border-hairline/70 bg-surface p-4">
            <SkeletonLines rows={3} />
          </section>
        </div>
      </div>
      <section className="rounded-lg border border-hairline/70 bg-surface p-4">
        <SkeletonTable rows={3} />
      </section>
    </div>
  );
}

function SystemStatusButton({
  health,
  alerts,
  alertsError,
  onRetryAlerts,
  loading,
  onRefresh,
}: {
  health: SystemHealthResponse | null;
  alerts: OperationalAlertsResponse | null;
  alertsError?: string;
  onRetryAlerts: () => void;
  loading: boolean;
  onRefresh: () => void;
}) {
  const healthOk = health?.status === 'ok';
  const alertLevel = alerts?.status;
  const bad = !health || !healthOk || Boolean(alertsError) || alertLevel === 'critical' || alertLevel === 'warning';
  const dot = !health ? 'bg-ink-muted' : bad ? 'bg-status-warning' : 'bg-status-good';
  const text = !health ? 'Sin lectura' : bad ? 'Revisar' : 'Sistema OK';

  return (
    <Popover
      align="right"
      trigger={(props) => (
        <WarmTooltip
          content="Ver estado del sistema y alertas"
          side="bottom"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <button
            {...props}
            type="button"
            className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink transition hover:bg-inset focus:outline-none focus:ring-2 focus:ring-cobalt/50"
          >
            <span className={`h-2 w-2 rounded-full ${dot}`} />
            <span className="hidden sm:inline">{text}</span>
            <IconChevronDown aria-hidden="true" size={14} stroke={1.75} className="text-ink-muted" />
          </button>
        </WarmTooltip>
      )}
      panelClassName="w-[min(92vw,22rem)] max-h-[70vh] overflow-y-auto space-y-2 p-2"
    >
      <SystemHealthPanel health={health} loading={loading} onRefresh={onRefresh} />
      <OperationalAlertsPanel report={alerts} error={alertsError} onRetry={onRetryAlerts} />
    </Popover>
  );
}

function SystemHealthPanel({
  health,
  loading,
  onRefresh,
}: {
  health: SystemHealthResponse | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const status = health?.status ?? 'unknown';
  const isOk = status === 'ok';
  const missing = health?.checks.schema?.missing ?? [];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {isOk ? (
            <IconCircleCheck aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          ) : (
            <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="text-status-warning" />
          )}
          <h2 className="text-sm font-medium text-ink">Sistema</h2>
        </div>
        <IconButton
          onClick={onRefresh}
          className="h-8 w-8 rounded-md border border-hairline/70 bg-transparent text-ink-secondary hover:border-hairline/70 hover:bg-surface-2 hover:text-ink"
          aria-label="Revisar sistema"
          tooltip="Revisar estado del sistema"
          side="left"
          icon={<IconRefresh aria-hidden="true" size={14} stroke={1.75} className={loading ? 'animate-spin' : ''} />}
        />
      </div>

      <div className="space-y-2 text-sm">
        <InfoRow label="Estado" value={isOk ? 'Listo' : status === 'unknown' ? 'Sin lectura' : 'Revisar'} />
        <InfoRow label="Entorno" value={health?.environment ?? <MissingValue />} />
        <InfoRow label="Base de datos" value={health?.checks.database?.status ?? <MissingValue />} />
        <InfoRow label="Schema" value={health?.checks.schema?.status ?? <MissingValue />} />
      </div>
      {missing.length > 0 ? <p className="mt-3 text-xs text-status-warning">Faltan: {missing.join(', ')}</p> : null}
    </section>
  );
}

function OperationalAlertsPanel({
  report,
  error,
  onRetry,
}: {
  report: OperationalAlertsResponse | null;
  error?: string;
  onRetry: () => void;
}) {
  const status = error ? 'unknown' : (report?.status ?? 'unknown');
  const alerts = report?.alerts ?? [];
  const tone = alertTone(status);

  return (
    <section className={`rounded-lg border p-4 ${tone.surface}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {status === 'ok' ? (
            <IconCircleCheck aria-hidden="true" size={16} stroke={1.75} className={tone.icon} />
          ) : (
            <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className={tone.icon} />
          )}
          <h2 className="text-sm font-medium text-ink">Alertas</h2>
        </div>
        <span className={`rounded-md px-2 py-1 text-xs uppercase ${tone.badge}`}>{statusLabel(status)}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} className="py-4" />
      ) : !report ? (
        <p className="text-sm text-ink-muted">Sin lectura operativa.</p>
      ) : alerts.length === 0 ? (
        <p className="text-sm text-ink-secondary">Sin alertas activas para {report.ticker}.</p>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const itemTone = alertTone(alert.severity);
            return (
              <div key={`${alert.code}-${alert.message}`} className={`rounded-lg border px-3 py-2 ${itemTone.item}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm text-ink">{alert.message}</p>
                  <span className={`shrink-0 rounded-md px-2 py-1 text-xs uppercase ${itemTone.badge}`}>
                    {statusLabel(alert.severity)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{alert.code}</p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function alertTone(status: string) {
  if (status === 'critical') {
    return {
      surface: 'border-status-critical/35 bg-status-critical/10',
      item: 'border-status-critical/25 bg-status-critical/10',
      icon: 'text-status-critical',
      badge: 'bg-status-critical/15 text-status-critical',
    };
  }
  if (status === 'warning') {
    return {
      surface: 'border-status-warning/35 bg-status-warning/10',
      item: 'border-status-warning/25 bg-status-warning/10',
      icon: 'text-status-warning',
      badge: 'bg-status-warning/15 text-status-warning',
    };
  }
  if (status === 'info') {
    return {
      surface: 'border-cobalt/20 bg-cobalt/10',
      item: 'border-cobalt/15 bg-cobalt/10',
      icon: 'text-cobalt',
      badge: 'bg-cobalt/15 text-cobalt',
    };
  }
  if (status === 'ok') {
    return {
      surface: 'border-status-good/30 bg-status-good/10',
      item: 'border-status-good/20 bg-status-good/10',
      icon: 'text-status-good',
      badge: 'bg-status-good/15 text-status-good',
    };
  }
  return {
    surface: 'border-hairline/70 bg-surface',
    item: 'border-hairline/70 bg-inset',
    icon: 'text-ink-secondary',
    badge: 'bg-surface-2 text-ink-secondary',
  };
}

function statusLabel(status: string) {
  if (status === 'critical') return 'Critica';
  if (status === 'warning') return 'Revision';
  if (status === 'info') return 'Info';
  if (status === 'ok') return 'OK';
  return 'Falta información';
}

function RiskProfilePanel({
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
              <ScopeButton active={scopeType === 'default'} label="Default" onClick={() => onScopeChange('default')} />
              <ScopeButton
                active={scopeType === 'asset_class'}
                disabled={!canUseAssetClass}
                label={asset?.asset_class ?? 'Clase'}
                onClick={() => onScopeChange('asset_class')}
              />
              <ScopeButton
                active={scopeType === 'ticker'}
                disabled={!canUseTicker}
                label={asset?.ticker ?? 'Ticker'}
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
              className="mt-1 h-9 w-full rounded-lg border border-hairline/70 bg-inset px-3 text-sm text-ink outline-none transition focus:border-cobalt/40"
            />
          </label>

          <PercentField label="Posición máx." value={draft.max_position_size} onChange={(value) => onChange('max_position_size', value)} />
          <PercentField label="Confianza min" value={draft.min_confidence_to_trade} onChange={(value) => onChange('min_confidence_to_trade', value)} />
          <PercentField label="Riesgo max" value={draft.max_expected_risk} onChange={(value) => onChange('max_expected_risk', value)} />
          <PercentField label="Stop" value={draft.stop_loss} onChange={(value) => onChange('stop_loss', value)} />
          <PercentField label="Objetivo" value={draft.take_profit} onChange={(value) => onChange('take_profit', value)} />

          <label className="flex items-center justify-between gap-3 rounded-lg border border-hairline/70 bg-inset px-3 py-2 text-sm text-ink-secondary">
            Permitir short
            <input
              type="checkbox"
              checked={draft.allow_short}
              onChange={(event) => onChange('allow_short', event.target.checked)}
              className="h-4 w-4 accent-cobalt"
            />
          </label>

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

function scopeLabel(scopeType: RiskProfileScopeType, scopeValue: string) {
  if (scopeType === 'ticker') return `Ticker ${scopeValue || 'sin activo'}`;
  if (scopeType === 'asset_class') return `Clase ${scopeValue || 'sin clase'}`;
  return 'Perfil global del usuario';
}

function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="grid grid-cols-[1fr_84px] items-center gap-3 text-xs text-ink-muted">
      <span>{label}</span>
      <span className="relative">
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          value={percentInputValue(value)}
          onChange={(event) => onChange(Number(event.target.value || 0) / 100)}
          className="h-9 w-full rounded-lg border border-hairline/70 bg-inset pl-3 pr-7 text-right text-sm text-ink outline-none transition focus:border-cobalt/40"
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-ink-muted">%</span>
      </span>
    </label>
  );
}

function hasProbabilities(probabilities?: Record<string, number | null | undefined> | null): boolean {
  if (!probabilities) return false;
  return (['BUY', 'HOLD', 'SELL'] as const).some(
    (key) => typeof probabilities[key] === 'number' && Number.isFinite(probabilities[key]),
  );
}

function DecisionHero({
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
  editRiskButtonRef: React.RefObject<HTMLButtonElement | null>;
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
  const reasons = analysis.reasons ?? (analysis.reason ? [analysis.reason] : []);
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

          {analysis.prediction_timestamp ? (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <IconClockHour3 aria-hidden="true" size={14} stroke={1.75} />
              Predicción del {formatDateTime(analysis.prediction_timestamp)}
            </p>
          ) : null}

          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div aria-live="polite">
              <p className="text-sm text-ink-secondary">
                <InfoLabel label="Decisión" hint="Lo que sugiere el modelo hoy: comprar, mantener o vender." />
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
              <MetricInline label="Modelo base" value={actionLabel(baseSignal)} />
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
            label={<InfoLabel label="Posición" hint="Qué parte de tu capital sugiere usar el perfil de riesgo en este activo." />}
            value={formatPercent(analysis.risk?.position_size)}
          />
          <MetricBox
            icon={<IconGauge aria-hidden="true" size={16} stroke={1.75} />}
            label="Riesgo esperado"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-hairline/70 bg-inset px-3 py-2 text-sm text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-cobalt/50"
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
    ? `El modelo sugería ${actionLabel(baseSignal).toLowerCase()}, pero la decisión final es ${actionLabel(finalSignal).toLowerCase()}`
    : `Decisión con el perfil ${profileName ?? 'predeterminado'}`;
  const detail = adjusted
    ? 'Las reglas de riesgo ajustaron la decisión final antes de mostrarla como recomendación.'
    : 'La recomendación respeta los límites del perfil: tamaño de la posición, stop, objetivo y bloqueos.';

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

function RiskPanel({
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

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconShieldCheck aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          <h2 className="text-sm font-medium text-ink">Riesgo</h2>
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
            <SmallMetric label="Tamaño" value={formatPercent(risk?.position_size)} />
            <SmallMetric label="Stop" value={formatPercent(risk?.stop_loss)} />
            <SmallMetric label="Objetivo" value={formatPercent(risk?.take_profit)} />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <SmallMetric label="Perfil" value={profileLabel} />
            <SmallMetric label="Base" value={risk?.pre_risk_action ?? analysis?.signal ?? <MissingValue />} />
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

function ModelPanel({
  analysis,
  error,
  onRetry,
}: {
  analysis: Analysis | null;
  error?: string;
  onRetry?: () => void;
}) {
  const model = analysis?.model;
  const feedback = analysis?.feedback;

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center gap-2">
        <IconBrain aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
        <h2 className="text-sm font-medium text-ink">Modelo</h2>
      </div>
      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : (
        <div className="space-y-3 text-sm">
          <InfoRow label="Nombre" value={model?.name ?? <MissingValue />} />
          <InfoRow label="Versión" value={model?.version ?? <MissingValue />} />
          <InfoRow label="Feature set" value={model?.feature_set ?? <MissingValue />} />
          <InfoRow label="Label" value={model?.label_method ?? <MissingValue />} />
          <InfoRow label="Resultado" value={analysis ? feedbackLabel(feedback) : <MissingValue />} />
        </div>
      )}
    </section>
  );
}

function AnalystConsensusPanel({
  consensus,
  error,
  onRetry,
}: {
  consensus: AnalystConsensusResponse | null;
  error?: string;
  onRetry: () => void;
}) {
  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconUsers aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Consenso de analistas</h2>
        </div>
        {consensus ? (
          <span className={`rounded-md px-2 py-1 text-xs ${recommendationTone(consensus.recommendation_key)}`}>
            {recommendationLabel(consensus.recommendation_key)}
          </span>
        ) : null}
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !consensus ? (
        <EmptyState
          icon={<IconUsers aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin consenso de analistas"
          hint="Todavía no hay una lectura de Wall Street guardada para este activo."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <SmallMetric label="Analistas" value={formatCount(consensus.analyst_count)} />
            <SmallMetric label="Objetivo medio" value={formatCurrencyOrNA(consensus.target_mean)} />
            <SmallMetric
              label="Rango"
              value={`${formatCurrencyOrNA(consensus.target_low)} - ${formatCurrencyOrNA(consensus.target_high)}`}
            />
          </div>

          <div className="grid grid-cols-5 gap-2 text-center">
            <RatingBucket label="Compra fuerte" value={consensus.strong_buy} tone="text-status-good" />
            <RatingBucket label="Compra" value={consensus.buy} tone="text-status-good" />
            <RatingBucket label="Mantener" value={consensus.hold} tone="text-ink-secondary" />
            <RatingBucket label="Venta" value={consensus.sell} tone="text-status-critical" />
            <RatingBucket label="Venta fuerte" value={consensus.strong_sell} tone="text-status-critical" />
          </div>
        </div>
      )}
    </section>
  );
}

function RatingBucket({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-2">
      <p className={`text-sm font-semibold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[10px] leading-tight text-ink-muted">{label}</p>
    </div>
  );
}

function recommendationLabel(key: string): string {
  const labels: Record<string, string> = {
    strong_buy: 'Compra fuerte',
    buy: 'Compra',
    hold: 'Mantener',
    sell: 'Venta',
    strong_sell: 'Venta fuerte',
    underperform: 'Bajo rendimiento',
    outperform: 'Sobre rendimiento',
  };
  return labels[key?.toLowerCase?.() ?? ''] ?? (key || 'Falta información');
}

function recommendationTone(key: string): string {
  const normalized = key?.toLowerCase?.() ?? '';
  if (normalized === 'strong_buy' || normalized === 'buy' || normalized === 'outperform') {
    return 'bg-status-good/15 text-status-good';
  }
  if (normalized === 'strong_sell' || normalized === 'sell' || normalized === 'underperform') {
    return 'bg-status-critical/15 text-status-critical';
  }
  return 'bg-surface-2 text-ink-secondary';
}

function BacktestPanel({
  rows,
  error,
  onRetry,
}: {
  rows: BacktestSummaryRow[];
  error?: string;
  onRetry: () => void;
}) {
  const latest = rows[0];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconChartBar aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Backtests</h2>
        </div>
        <span className="text-xs text-ink-muted">{rows.length}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !latest ? (
        <EmptyState
          icon={<IconChartBar aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin backtests persistidos"
          hint="El modelo se reentrena solo cada domingo."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[320px_minmax(0,1fr)] xl:items-start">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-2">
            <SmallMetric label={<MetricLabel term="result" />} value={formatPercent(latest.metrics?.total_return)} />
            <SmallMetric label={<MetricLabel term="worstDrop" />} value={formatPercent(latest.metrics?.max_drawdown)} />
            <SmallMetric label={<InfoLabel label="Profit factor" hint="Ganancia bruta ÷ pérdida bruta. > 1 = estrategia rentable." />} value={formatNumber(latest.metrics?.profit_factor)} />
            <SmallMetric label={<MetricLabel term="operations" />} value={formatCount(latest.metrics?.active_trade_count)} />
          </div>

          <DataTable
            ariaLabel="Backtests persistidos"
            rows={rows}
            getRowKey={(row, i) => row.id ?? row.name ?? String(i)}
            columns={[
              {
                key: 'modelo',
                header: 'Modelo',
                render: (row) => (
                  <span className="whitespace-nowrap text-ink">
                    {row.model?.name ?? 'Modelo'}:{row.model?.version ?? row.name ?? <MissingValue />}
                  </span>
                ),
              },
              { key: 'retorno', header: METRIC_COPY.result.label, numeric: true, render: (row) => <span className={metricTone(row.metrics?.total_return)}>{formatPercent(row.metrics?.total_return)}</span> },
              { key: 'dd', header: METRIC_COPY.worstDrop.label, numeric: true, render: (row) => formatPercent(row.metrics?.max_drawdown) },
              { key: 'pf', header: 'PF', numeric: true, render: (row) => formatNumber(row.metrics?.profit_factor) },
              { key: 'fecha', header: 'Fecha', numeric: true, priority: 'secondary', render: (row) => (row.created_at ? formatShortDate(row.created_at) : <MissingValue />) },
            ]}
          />
        </div>
      )}
    </section>
  );
}

function PaperTradingPanel({
  onPersist,
  paper,
  runs,
  runsError,
  riskError,
  onRetryRisk,
  saving,
  status,
  error,
  onRetry,
}: {
  onPersist: () => void;
  paper: PaperTradingResponse | null;
  runs: PaperTradingRunRow[];
  runsError?: string;
  riskError?: string | null;
  onRetryRisk: () => void;
  saving: boolean;
  status: string | null;
  error?: string;
  onRetry: () => void;
}) {
  const metrics = paper?.metrics;
  const note = paper ? paperTradingNote(metrics) : null;
  const recentSignals = (paper?.timeline ?? []).slice(-5).reverse();
  const recentTrades = (paper?.timeline ?? [])
    .filter((row) => Math.abs(row.exposure_delta ?? 0) > 0)
    .slice(-5)
    .reverse();

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconActivity aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          <h2 className="text-sm font-medium text-ink">Simulación con dinero ficticio</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-md px-2 py-1 text-xs ${paperPositionTone(metrics?.open_position)}`}>
            {positionLabel(metrics?.open_position)}
          </span>
          <WarmTooltip
            content="Guardar esta simulación para compararla después"
            side="bottom"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <button
              type="button"
              onClick={onPersist}
              disabled={!paper || saving}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-hairline/70 px-3 text-xs text-ink transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconDeviceFloppy aria-hidden="true" size={14} stroke={1.75} />
              {saving ? 'Guardando' : 'Guardar'}
            </button>
          </WarmTooltip>
        </div>
      </div>
      <p className="mb-4 text-xs text-ink-secondary">
        Qué habría pasado si hubieras seguido las señales del modelo, sin arriesgar dinero real.
      </p>
      {status ? <p className="mb-4 text-xs text-ink-secondary">{status}</p> : null}
      {riskError ? <MissingData reason={riskError} onRetry={onRetryRisk} className="mb-4 py-4" /> : null}

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !paper ? (
        <EmptyState
          icon={<IconActivity aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin simulación disponible"
          hint="Las predicciones se generan solas después de la descarga diaria."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <SmallMetric label={<MetricLabel term="accountValue" />} value={formatCurrencyOrNA(metrics?.final_equity ?? metrics?.initial_capital)} />
            <SmallMetric label={<MetricLabel term="result" />} value={formatPercent(metrics?.total_return)} />
            <SmallMetric label={<MetricLabel term="worstDrop" />} value={formatPercent(metrics?.max_drawdown)} />
            <SmallMetric label={<MetricLabel term="operations" />} value={formatCount(metrics?.trade_count)} />
            <SmallMetric label={<MetricLabel term="invested" />} value={formatPercent(metrics?.average_abs_exposure)} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] xl:items-start">
            <div className="rounded-lg border border-hairline/70 p-3">
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-medium text-ink">Evolución de la cuenta</h3>
                  <p className="text-xs text-ink-muted">
                    {formatCount(metrics?.signal_count)} señales del modelo, {formatCount(metrics?.active_signal_count)} de compra o venta
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                  <InfoLabel label={METRIC_COPY.costPerOperation.label} hint={METRIC_COPY.costPerOperation.hint} />
                  {metrics?.fee_bps == null || metrics?.slippage_bps == null ? (
                    <MissingValue />
                  ) : (
                    formatCostPercent(metrics.fee_bps + metrics.slippage_bps)
                  )}
                </span>
              </div>
              {note ? <p className="mb-3 rounded-md bg-inset px-3 py-2 text-xs text-ink-secondary">{note}</p> : null}
              <Suspense fallback={<ChartLoadingState height={260} />}>
                <EquityCurveChart data={paper.timeline} />
              </Suspense>
            </div>

            <PaperTradingRunsPanel rows={runs} error={runsError} onRetry={onRetry} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
            {recentTrades.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-ink">Operaciones recientes</h3>
                <DataTable
                  ariaLabel="Operaciones recientes de paper trading"
                  rows={recentTrades}
                  getRowKey={(row, i) => `trade-${row.timestamp ?? i}`}
                  columns={[
                    { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatShortDate(row.timestamp) : <MissingValue />) },
                    { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{actionLabel(row.action)}</span> },
                    { key: 'delta', header: 'Cambio de posición', numeric: true, priority: 'secondary', render: (row) => formatPercent(row.exposure_delta) },
                    { key: 'costo', header: 'Costo', numeric: true, render: (row) => formatBasisPoints(row.cost) },
                    { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, render: (row) => formatCurrencyOrNA(row.equity) },
                  ]}
                />
              </div>
            ) : null}

            {recentSignals.length === 0 ? (
              <div className={recentTrades.length === 0 ? 'xl:col-span-2' : undefined}>
                <EmptyState
                  icon={<IconActivity aria-hidden="true" size={24} stroke={1.75} />}
                  title="Todavía no hay señales para mostrar"
                />
              </div>
            ) : (
              <div className={recentTrades.length === 0 ? 'xl:col-span-2' : undefined}>
                <h3 className="mb-2 text-sm font-medium text-ink">Señales recientes</h3>
                <DataTable
                  ariaLabel="Señales recientes de paper trading"
                  rows={recentSignals}
                  getRowKey={(row, i) => `signal-${row.timestamp ?? i}`}
                  columns={[
                    { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatShortDate(row.timestamp) : <MissingValue />) },
                    { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{actionLabel(row.action)}</span> },
                    { key: 'precio', header: 'Precio', numeric: true, priority: 'secondary', render: (row) => formatCurrencyOrNA(row.price) },
                    { key: 'posicion', header: 'Posición', render: (row) => positionLabel(row.position_state) },
                    { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, render: (row) => formatCurrencyOrNA(row.equity) },
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function PaperTradingRunsPanel({
  rows,
  error,
  onRetry,
}: {
  rows: PaperTradingRunRow[];
  error?: string;
  onRetry: () => void;
}) {
  const best = [...rows].sort((a, b) => (b.metrics?.total_return ?? -Infinity) - (a.metrics?.total_return ?? -Infinity))[0];

  return (
    <div className="rounded-lg border border-hairline/70 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-ink">Simulaciones guardadas</h3>
          {error ? null : (
            <p className="text-xs text-ink-muted">
              {rows.length > 0 && best ? `Mejor resultado: ${formatPercent(best.metrics?.total_return)}` : 'Todavía no guardas ninguna'}
            </p>
          )}
        </div>
        {error ? null : <span className="text-xs text-ink-muted">{rows.length}</span>}
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconDeviceFloppy aria-hidden="true" size={24} stroke={1.75} />}
          title="Aún no hay simulaciones guardadas"
          hint="Pulsa «Guardar» para conservar esta y compararla después."
        />
      ) : (
        <DataTable
          ariaLabel="Simulaciones guardadas"
          rows={rows}
          getRowKey={(row, i) => row.id ?? row.name ?? String(i)}
          columns={[
            {
              key: 'modelo',
              header: 'Modelo',
              render: (row) => (
                <span className="whitespace-nowrap text-ink">
                  {row.model?.name ?? row.params?.model_name ?? 'Modelo'}:
                  {row.model?.version ?? row.params?.model_version ?? row.name ?? <MissingValue />}
                </span>
              ),
            },
            { key: 'retorno', header: METRIC_COPY.result.label, numeric: true, render: (row) => <span className={metricTone(row.metrics?.total_return)}>{formatPercent(row.metrics?.total_return)}</span> },
            { key: 'dd', header: METRIC_COPY.worstDrop.label, numeric: true, render: (row) => formatPercent(row.metrics?.max_drawdown) },
            { key: 'trades', header: METRIC_COPY.operations.label, numeric: true, render: (row) => formatCount(row.metrics?.trade_count) },
            { key: 'equity', header: METRIC_COPY.accountValue.label, numeric: true, priority: 'secondary', render: (row) => formatCurrencyOrNA(row.metrics?.final_equity) },
            { key: 'fecha', header: 'Fecha', numeric: true, priority: 'secondary', render: (row) => (row.created_at ? formatShortDate(row.created_at) : <MissingValue />) },
          ]}
        />
      )}
    </div>
  );
}

function FeedbackQualityPanel({
  report,
  error,
  onRetry,
}: {
  report: FeedbackSummaryResponse | null;
  error?: string;
  onRetry: () => void;
}) {
  const summary = report?.summary;
  const actionRows = report?.by_action ?? [];

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconShieldCheck aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />
          <h2 className="text-sm font-medium text-ink">Calidad del modelo</h2>
        </div>
        <span className="text-xs text-ink-muted">{formatCount(summary?.evaluated_predictions)}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : !report || !summary?.evaluated_predictions ? (
        <EmptyState
          icon={<IconShieldCheck aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin feedback evaluado todavía"
          hint="Aparece cuando una predicción pasada ya tiene su etiqueta materializada."
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
            <SmallMetric label="Acierto" value={formatPercent(summary.accuracy)} />
            <SmallMetric label="Confianza" value={formatPercent(summary.mean_confidence)} />
            <SmallMetric label="Retorno medio" value={formatPercent(summary.mean_outcome_return)} />
            <SmallMetric label="Retorno total" value={formatPercent(summary.total_outcome_return)} />
          </div>

          <DataTable
            ariaLabel="Calidad del modelo por acción"
            rows={actionRows}
            getRowKey={(row, i) => row.action ?? String(i)}
            columns={[
              { key: 'accion', header: 'Acción', render: (row) => <span className={`font-medium ${signalTone(row.action ?? 'HOLD').text}`}>{row.action ?? 'HOLD'}</span> },
              { key: 'casos', header: 'Casos', numeric: true, render: (row) => formatCount(row.count) },
              { key: 'acierto', header: 'Acierto', numeric: true, render: (row) => formatPercent(row.accuracy) },
              { key: 'conf', header: 'Confianza', numeric: true, priority: 'secondary', render: (row) => formatPercent(row.mean_confidence) },
              { key: 'retorno', header: 'Retorno', numeric: true, render: (row) => <span className={metricTone(row.total_outcome_return)}>{formatPercent(row.total_outcome_return)}</span> },
            ]}
          />
        </div>
      )}
    </section>
  );
}

function PredictionHistoryPanel({
  rows,
  error,
  onRetry,
}: {
  rows: PredictionAuditRow[];
  error?: string;
  onRetry: () => void;
}) {
  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconHistory aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
          <h2 className="text-sm font-medium text-ink">Auditoría</h2>
        </div>
        <span className="text-xs text-ink-muted">{rows.length}</span>
      </div>

      {error ? (
        <MissingData reason={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconInbox aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin predicciones históricas"
          hint="Cada corrida de inferencia agrega una fila auditable."
        />
      ) : (
        <DataTable
          ariaLabel="Historial de predicciones"
          rows={rows}
          getRowKey={(row, i) => String(row.prediction_id ?? row.timestamp ?? i)}
          columns={[
            { key: 'fecha', header: 'Fecha', render: (row) => (row.timestamp ? formatShortDate(row.timestamp) : <MissingValue />) },
            { key: 'accion', header: 'Acción', priority: 'secondary', render: (row) => <span className={`font-medium ${signalTone(row.action).text}`}>{actionLabel(row.action)}</span> },
            {
              key: 'modelo',
              header: 'Modelo',
              render: (row) => (
                <span className="whitespace-nowrap text-ink">
                  {row.model?.name ?? 'Modelo'}:{row.model?.version ?? <MissingValue />}
                </span>
              ),
            },
            { key: 'conf', header: 'Confianza', numeric: true, render: (row) => formatPercent(row.confidence) },
            { key: 'resultado', header: 'Resultado', priority: 'secondary', render: (row) => feedbackLabel(row.feedback) },
            {
              key: 'riesgo',
              header: 'Riesgo',
              priority: 'secondary',
              render: (row) => {
                const blocked = row.risk?.blocked_reasons ?? [];
                return blocked.length > 0
                  ? blocked.map(humanizeReason).join(', ')
                  : formatPercent(row.risk?.position_size);
              },
            },
          ]}
        />
      )}
    </section>
  );
}

function PriceSnapshot({ prices }: { prices: PricePoint[] }) {
  const latest = prices[0];
  if (!latest) {
    return <span className="text-sm text-ink-muted">Sin precio</span>;
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-hairline/70 bg-inset px-3 py-2">
      <IconCoin aria-hidden="true" size={16} stroke={1.75} className="text-beam" />
      <span className="text-sm font-medium tabular-nums text-ink">
        {formatCurrency(Number(latest.close))}
      </span>
    </div>
  );
}

function PricePanel({
  prices,
  ticker,
  signals,
  error,
  onRetry,
}: {
  prices: PricePoint[];
  ticker: string;
  signals: { timestamp?: string; action: Signal }[];
  error?: string;
  onRetry: () => void;
}) {
  const latest = prices[0];
  const oldest = prices[prices.length - 1];
  const asOf = latest?.timestamp ? formatShortDate(latest.timestamp) : null;

  return (
    <section className="rounded-lg border border-hairline/70 bg-surface p-4">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-ink">Precio</h2>
          {asOf ? <p className="text-xs text-ink-muted">Último cierre {asOf}</p> : null}
        </div>
        <PriceSnapshot prices={prices} />
      </div>
      {prices.length > 0 ? (
        <>
          <p className="sr-only">
            Gráfico de precio de {ticker || 'el activo'}
            {oldest?.timestamp && latest?.timestamp
              ? `, del ${formatShortDate(oldest.timestamp)} al ${formatShortDate(latest.timestamp)}`
              : ''}
            {latest ? `. Último cierre ${formatCurrency(Number(latest.close))}.` : '.'}
          </p>
          <Suspense fallback={<ChartLoadingState height={420} />}>
            <FinancialChart data={prices} signals={signals} />
          </Suspense>
        </>
      ) : error ? (
        <MissingData
          reason={error}
          hint="Vuelve a intentarlo cuando el servicio esté disponible."
          onRetry={onRetry}
          className="min-h-[420px] justify-center"
        />
      ) : (
        <EmptyState
          icon={<IconChartBar aria-hidden="true" size={24} stroke={1.75} />}
          title="Sin histórico de precio"
          hint="Los datos de este activo se descargan solos cada día a las 06:20."
          className="min-h-[420px] justify-center"
        />
      )}
    </section>
  );
}

function StatusPill({ source, loading }: { source?: string; loading: boolean }) {
  if (loading) {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconActivity aria-hidden="true" size={16} stroke={1.75} className="animate-pulse text-cobalt" />
        Actualizando
      </span>
    );
  }

  if (source === 'prediction') {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconCircleCheck aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
        Modelo activo
      </span>
    );
  }

  if (source === 'fallback_indicators') {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconCircleMinus aria-hidden="true" size={16} stroke={1.75} className="text-status-warning" />
        Indicadores
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-muted">
      <IconCircleMinus aria-hidden="true" size={16} stroke={1.75} className="text-ink-muted" />
      Falta información
    </span>
  );
}

function RelativeTime({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const id = window.setInterval(update, 15_000);
    return () => window.clearInterval(id);
  }, [since]);
  const secs = Math.max(0, Math.round((now - since) / 1000));
  const label =
    secs < 45
      ? `hace ${secs}s`
      : secs < 3600
        ? `hace ${Math.round(secs / 60)} min`
        : `hace ${Math.round(secs / 3600)} h`;
  return <span title={`Actualizado ${label}`}>Actualizado {label}</span>;
}

function SourceRibbon({ source }: { source?: string }) {
  if (!source || source === 'prediction') return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-ink"
    >
      <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0 text-status-warning" />
      <p>
        Sin modelo versionado para este activo: se muestran indicadores técnicos, no una predicción del modelo.
      </p>
    </div>
  );
}

function MetricInline({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div>
      <p className="text-sm text-ink-secondary">{label}</p>
      <p className="text-lg font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

function MetricBox({ icon, label, value }: { icon?: ReactNode; label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-3">
      {icon ? <div className="mb-2 text-ink-secondary">{icon}</div> : null}
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="text-lg font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

function SmallMetric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-inset p-3">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 text-sm font-medium tabular-nums text-ink">{value}</p>
    </div>
  );
}

/** A metric name with its "?" explanation, from the shared copy so every tab says the same thing. */
function MetricLabel({ term }: { term: keyof typeof METRIC_COPY }) {
  return <InfoLabel label={METRIC_COPY[term].label} hint={METRIC_COPY[term].hint} />;
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-hairline/45 pb-2 last:border-b-0 last:pb-0">
      <span className="text-ink-muted">{label}</span>
      <span className="truncate text-right text-ink">{value}</span>
    </div>
  );
}

function ChartLoadingState({ height }: { height: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-lg border border-dashed border-hairline/70 text-sm text-ink-muted"
      style={{ height }}
    >
      Cargando gráfico
    </div>
  );
}

function signalTone(signal: Signal) {
  if (signal === 'BUY') {
    return {
      surface: 'border-status-good/30 bg-status-good/[0.08]',
      text: 'text-status-good',
      icon: 'text-status-good',
      iconBg: 'bg-status-good/15',
    };
  }
  if (signal === 'SELL') {
    return {
      surface: 'border-status-critical/30 bg-status-critical/[0.08]',
      text: 'text-status-critical',
      icon: 'text-status-critical',
      iconBg: 'bg-status-critical/15',
    };
  }
  return {
    surface: 'border-hairline/70 bg-surface',
    text: 'text-ink',
    icon: 'text-ink-secondary',
    iconBg: 'bg-surface-2',
  };
}

function SignalIcon({ signal, className }: { signal: Signal; className: string }) {
  if (signal === 'BUY') return <IconTrendingUp aria-hidden="true" size={24} stroke={1.75} className={className} />;
  if (signal === 'SELL') return <IconTrendingDown aria-hidden="true" size={24} stroke={1.75} className={className} />;
  return <IconCircleMinus aria-hidden="true" size={24} stroke={1.75} className={className} />;
}

function percentInputValue(value: number) {
  if (Number.isNaN(value)) return 0;
  return Math.round(value * 100);
}

function formatNumber(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return value.toFixed(2);
}

function formatBasisPoints(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return `${(value * 10_000).toFixed(1)} bps`;
}

function formatCount(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return String(Math.round(value));
}

function metricTone(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'text-ink-secondary';
  if (value > 0) return 'text-status-good';
  if (value < 0) return 'text-status-critical';
  return 'text-ink-secondary';
}

function paperPositionTone(position?: string | null) {
  if (position === 'LONG') return 'bg-status-good/15 text-status-good';
  if (position === 'SHORT') return 'bg-status-critical/15 text-status-critical';
  return 'bg-surface-2 text-ink-secondary';
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
}

function formatCurrencyOrNA(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return formatCurrency(value);
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('es-MX', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

function humanizeReason(reason: string) {
  const map: Record<string, string> = {
    confidence_below_trade_threshold: 'Confianza insuficiente',
    short_disabled: 'Ventas en corto desactivadas',
    expected_risk_above_limit: 'Riesgo esperado sobre el límite',
  };
  return map[reason] ?? reason.replaceAll('_', ' ');
}

function feedbackLabel(feedback?: FeedbackMetadata) {
  if (!feedback || feedback.actual_label === undefined || feedback.actual_label === null) return 'Pendiente';
  if (feedback.is_correct === true) return `Acertó (${feedback.actual_label})`;
  if (feedback.is_correct === false) return `Falló (${feedback.actual_label})`;
  return feedback.actual_label;
}
