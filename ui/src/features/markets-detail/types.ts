export type Signal = 'BUY' | 'SELL' | 'HOLD' | string;
export type RiskProfileScopeType = 'default' | 'asset_class' | 'ticker';
export type TabKey = 'resumen' | 'empresa' | 'precio' | 'riesgo' | 'backtests' | 'paper' | 'auditoria';

export interface Asset {
  id: string;
  ticker: string;
  name?: string;
  asset_class?: string;
}

export interface RiskMetadata {
  position_size?: number;
  stop_loss?: number | null;
  take_profit?: number | null;
  blocked_reasons?: string[];
  pre_risk_action?: Signal | null;
  profile_source?: string | null;
  profile_name?: string | null;
}

export interface ModelMetadata {
  name?: string;
  version?: string;
  run_id?: string;
  feature_set?: string;
  label_method?: string;
  horizon?: number;
  trained_at?: string | null;
  created_at?: string | null;
}

export interface FeedbackMetadata {
  actual_label?: string | null;
  is_correct?: boolean | null;
  outcome_return?: number | null;
}

export interface Analysis {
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
  prediction_created_at?: string | null;
  expected_return?: number | null;
  expected_risk?: number | null;
}

export interface AnalysisResponse {
  ticker: string;
  timestamp: string;
  source?: 'prediction' | 'fallback_indicators' | string;
  analysis: Analysis;
}

export interface AnalystConsensusResponse {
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

export interface PredictionAuditRow {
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

export interface FeedbackGroupRow {
  action?: Signal | null;
  bucket?: string | null;
  count?: number;
  accuracy?: number | null;
  mean_confidence?: number | null;
  mean_outcome_return?: number | null;
  total_outcome_return?: number | null;
}

export interface FeedbackSummaryResponse {
  summary: {
    evaluated_predictions?: number;
    directional_predictions?: number;
    abstentions?: number;
    directional_accuracy?: number | null;
    mean_signal_return?: number | null;
    brier_score?: number | null;
    calibration_gap?: number | null;
    accuracy?: number | null;
    mean_confidence?: number | null;
    mean_outcome_return?: number | null;
    total_outcome_return?: number | null;
  };
  by_action: FeedbackGroupRow[];
  by_confidence_bucket: FeedbackGroupRow[];
}

export interface SystemHealthResponse {
  status: 'ok' | 'degraded' | string;
  environment: string;
  timestamp: string;
  checks: Record<string, { status?: string; reason?: string; missing?: string[] }>;
}

export interface OperationalAlert {
  severity: 'info' | 'warning' | 'critical' | string;
  code: string;
  message: string;
  details?: Record<string, string | number | boolean | null>;
}

export interface OperationalAlertsResponse {
  ticker: string;
  status: 'ok' | 'info' | 'warning' | 'critical' | string;
  timestamp: string;
  alerts: OperationalAlert[];
}

export interface BacktestSummaryRow {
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

export interface PaperTradingTimelineRow {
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

export interface PaperTradingResponse {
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

export interface PaperTradingRunRow {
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

export interface RiskProfile {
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

export interface RiskProfileResponse {
  source: 'default' | 'user' | string;
  is_default?: boolean;
  profile: RiskProfile;
}
