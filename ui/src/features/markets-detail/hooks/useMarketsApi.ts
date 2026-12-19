import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import type { PricePoint } from '../../../components/FinancialChart';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import type {
  AnalysisResponse,
  AnalystConsensusResponse,
  Asset,
  BacktestSummaryRow,
  FeedbackSummaryResponse,
  OperationalAlertsResponse,
  PaperTradingResponse,
  PaperTradingRunRow,
  PredictionAuditRow,
  RiskProfile,
  RiskProfileResponse,
  RiskProfileScopeType,
  SystemHealthResponse,
} from '../types.ts';

export type {
  Analysis,
  AnalysisResponse,
  AnalystConsensusResponse,
  Asset,
  BacktestSummaryRow,
  FeedbackGroupRow,
  FeedbackMetadata,
  FeedbackSummaryResponse,
  ModelMetadata,
  OperationalAlert,
  OperationalAlertsResponse,
  PaperTradingResponse,
  PaperTradingRunRow,
  PaperTradingTimelineRow,
  PredictionAuditRow,
  RiskMetadata,
  RiskProfile,
  RiskProfileResponse,
  RiskProfileScopeType,
  Signal,
  SystemHealthResponse,
} from '../types.ts';

export const AUTO_REFRESH_MS = 60_000;

const EMPTY_ASSETS: Asset[] = [];
const EMPTY_PRICES: PricePoint[] = [];
const EMPTY_PREDICTIONS: PredictionAuditRow[] = [];
const EMPTY_BACKTESTS: BacktestSummaryRow[] = [];
const EMPTY_PAPER_RUNS: PaperTradingRunRow[] = [];

function normalizeRiskProfileResponse(data: RiskProfileResponse): RiskProfileResponse {
  const isDefault = data.is_default ?? data.source === 'default';
  return { ...data, is_default: isDefault };
}

export function useAssetsQuery() {
  const query = useQuery<Asset[]>({
    queryKey: queryKeys.markets.assets(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<Asset[]>(`${API_BASE_URL}/assets`, { signal });
      return response.data;
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    assets: query.data ?? EMPTY_ASSETS,
    loading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error ? apiErrorDetail(query.error, 'No se pudieron cargar los activos.') : null,
    refetch,
  };
}

export function useSystemHealthQuery() {
  const query = useQuery<SystemHealthResponse>({
    queryKey: queryKeys.system.health(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<SystemHealthResponse>(`${API_BASE_URL}/health`, { signal });
      return response.data;
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    health: query.error ? null : (query.data ?? null),
    loading: query.isLoading || query.isFetching,
    refetch,
  };
}

export function useTickerQueries(ticker: string, autoRefresh: boolean) {
  const enabled = Boolean(ticker);
  const refetchInterval = enabled && autoRefresh ? AUTO_REFRESH_MS : false;

  const pricesQuery = useQuery<PricePoint[]>({
    queryKey: queryKeys.markets.prices(ticker, 240),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<PricePoint[]>(`${API_BASE_URL}/prices/${ticker}?limit=240`, { signal });
      return response.data;
    },
  });

  const analysisQuery = useQuery<AnalysisResponse | null>({
    queryKey: queryKeys.markets.analysis(ticker),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<AnalysisResponse | null>(`${API_BASE_URL}/analysis/${ticker}`, { signal });
      return response.data;
    },
  });

  const analystConsensusQuery = useQuery<AnalystConsensusResponse | null>({
    queryKey: queryKeys.markets.analystConsensus(ticker),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<AnalystConsensusResponse | null>(
        `${API_BASE_URL}/analyst-consensus/${ticker}`,
        { signal },
      );
      return response.data;
    },
  });

  const historyQuery = useQuery<PredictionAuditRow[]>({
    queryKey: queryKeys.markets.predictions(ticker, 8),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<PredictionAuditRow[]>(
        `${API_BASE_URL}/predictions/${ticker}?limit=8`,
        { signal },
      );
      return response.data;
    },
  });

  const feedbackQuery = useQuery<FeedbackSummaryResponse | null>({
    queryKey: queryKeys.markets.feedback(ticker, 250),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<FeedbackSummaryResponse | null>(
        `${API_BASE_URL}/feedback/${ticker}?limit=250`,
        { signal },
      );
      return response.data;
    },
  });

  const alertsQuery = useQuery<OperationalAlertsResponse | null>({
    queryKey: queryKeys.markets.alerts(ticker),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<OperationalAlertsResponse | null>(
        `${API_BASE_URL}/alerts/${ticker}`,
        { signal },
      );
      return response.data;
    },
  });

  const backtestsQuery = useQuery<BacktestSummaryRow[]>({
    queryKey: queryKeys.markets.backtests(ticker, 5),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<BacktestSummaryRow[]>(
        `${API_BASE_URL}/backtests/${ticker}?limit=5`,
        { signal },
      );
      return response.data;
    },
  });

  const paperQuery = useQuery<PaperTradingResponse | null>({
    queryKey: queryKeys.markets.paperTrading(ticker, 250),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<PaperTradingResponse | null>(
        `${API_BASE_URL}/paper-trading/${ticker}?limit=250`,
        { signal },
      );
      return response.data;
    },
  });

  const paperRunsQuery = useQuery<PaperTradingRunRow[]>({
    queryKey: queryKeys.markets.paperTradingRuns(ticker, 8),
    enabled,
    refetchInterval,
    queryFn: async ({ signal }) => {
      const response = await axios.get<PaperTradingRunRow[]>(
        `${API_BASE_URL}/paper-trading-runs/${ticker}?limit=8`,
        { signal },
      );
      return response.data;
    },
  });

  const sectionErrors: Record<string, string> = {};
  if (pricesQuery.error) {
    sectionErrors.prices = apiErrorDetail(pricesQuery.error, 'No se pudo cargar el histórico de precio.');
  }
  if (analysisQuery.error) {
    sectionErrors.analysis = apiErrorDetail(analysisQuery.error, 'No se pudo cargar el análisis.');
  }
  if (analystConsensusQuery.error) {
    sectionErrors.analystConsensus = apiErrorDetail(
      analystConsensusQuery.error,
      'No se pudo cargar el consenso de analistas.',
    );
  }
  if (historyQuery.error) {
    sectionErrors.history = apiErrorDetail(historyQuery.error, 'No se pudo cargar el historial.');
  }
  if (feedbackQuery.error) {
    sectionErrors.feedback = apiErrorDetail(feedbackQuery.error, 'No se pudo cargar el feedback.');
  }
  if (alertsQuery.error) {
    sectionErrors.alerts = apiErrorDetail(alertsQuery.error, 'No se pudieron cargar las alertas.');
  }
  if (backtestsQuery.error) {
    sectionErrors.backtests = apiErrorDetail(backtestsQuery.error, 'No se pudieron cargar los backtests.');
  }
  if (paperQuery.error) {
    sectionErrors.paper = apiErrorDetail(paperQuery.error, 'No se pudo cargar la simulación.');
  }
  if (paperRunsQuery.error) {
    sectionErrors.paperRuns = apiErrorDetail(
      paperRunsQuery.error,
      'No se pudieron cargar las simulaciones guardadas.',
    );
  }

  const allQueries = [
    pricesQuery,
    analysisQuery,
    analystConsensusQuery,
    historyQuery,
    feedbackQuery,
    alertsQuery,
    backtestsQuery,
    paperQuery,
    paperRunsQuery,
  ];

  const loading = enabled && allQueries.some((q) => q.isLoading || q.isFetching);
  const maxUpdatedAt = Math.max(0, ...allQueries.map((q) => q.dataUpdatedAt));

  const pricesRefetch = pricesQuery.refetch;
  const analysisRefetch = analysisQuery.refetch;
  const consensusRefetch = analystConsensusQuery.refetch;
  const historyRefetch = historyQuery.refetch;
  const feedbackRefetch = feedbackQuery.refetch;
  const alertsRefetch = alertsQuery.refetch;
  const backtestsRefetch = backtestsQuery.refetch;
  const paperRefetch = paperQuery.refetch;
  const paperRunsRefetch = paperRunsQuery.refetch;

  const refetchAll = useCallback(async () => {
    await Promise.all([
      pricesRefetch(),
      analysisRefetch(),
      consensusRefetch(),
      historyRefetch(),
      feedbackRefetch(),
      alertsRefetch(),
      backtestsRefetch(),
      paperRefetch(),
      paperRunsRefetch(),
    ]);
  }, [
    pricesRefetch,
    analysisRefetch,
    consensusRefetch,
    historyRefetch,
    feedbackRefetch,
    alertsRefetch,
    backtestsRefetch,
    paperRefetch,
    paperRunsRefetch,
  ]);

  return {
    prices: pricesQuery.data ?? EMPTY_PRICES,
    analysisResponse: analysisQuery.data ?? null,
    analystConsensus: analystConsensusQuery.data ?? null,
    predictionHistory: historyQuery.data ?? EMPTY_PREDICTIONS,
    feedbackSummary: feedbackQuery.data ?? null,
    operationalAlerts: alertsQuery.data ?? null,
    backtests: backtestsQuery.data ?? EMPTY_BACKTESTS,
    paperTrading: paperQuery.data ?? null,
    paperTradingRuns: paperRunsQuery.data ?? EMPTY_PAPER_RUNS,
    sectionErrors,
    error: sectionErrors.analysis && sectionErrors.prices ? sectionErrors.prices : null,
    loading,
    lastFetchAt: maxUpdatedAt > 0 ? maxUpdatedAt : null,
    refetchAll,
  };
}

export function useRiskProfileQuery(scopeType: RiskProfileScopeType, scopeValue: string) {
  const query = useQuery<RiskProfileResponse>({
    queryKey: queryKeys.markets.riskProfile(scopeType, scopeValue),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ scope_type: scopeType });
      if (scopeValue) {
        params.set('scope_value', scopeValue);
      }
      const response = await axios.get<RiskProfileResponse>(`${API_BASE_URL}/risk-profile?${params}`, { signal });
      return normalizeRiskProfileResponse(response.data);
    },
  });

  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    riskProfile: query.data ?? null,
    loading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error ? apiErrorDetail(query.error, 'No se pudo cargar el perfil de riesgo.') : null,
    refetch,
  };
}

export function useSaveRiskProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: RiskProfile & { scope_type: RiskProfileScopeType; scope_value: string }) => {
      const response = await axios.put<RiskProfileResponse>(`${API_BASE_URL}/risk-profile`, payload);
      return normalizeRiskProfileResponse(response.data);
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(
        queryKeys.markets.riskProfile(variables.scope_type, variables.scope_value),
        data,
      );
    },
  });
}

export function usePersistPaperTradingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ticker: string) => {
      const response = await axios.get<PaperTradingResponse>(
        `${API_BASE_URL}/paper-trading/${ticker}?limit=250&persist=true`,
      );
      return response.data;
    },
    onSuccess: async (data, ticker) => {
      queryClient.setQueryData(queryKeys.markets.paperTrading(ticker, 250), data);
      await queryClient.invalidateQueries({ queryKey: queryKeys.markets.paperTradingRuns(ticker, 8) });
    },
  });
}
