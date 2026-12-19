import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import { DEFAULT_SPACE, useFinanceSpace } from '../space.ts';
import { financeKeys } from '../queryKeys.ts';
import type {
  BudgetPayload,
  CategorizeResult,
  CategoryRulePayload,
  CategoryRuleResult,
  FinanceAccount,
  FinanceBudget,
  FinanceCategory,
  FinanceGoal,
  FinanceSummary,
  FinanceTransaction,
  FinanceTrend,
  GoalPayload,
  NetWorthPayload,
  NetWorthSnapshot,
  RecurringBill,
  RecurringBillPayment,
  RecurringBillPaymentPayload,
  RecurringBillPayload,
  TransactionFilters,
  TransactionPayload,
} from '../types.ts';

const FINANCE_BASE_URL = `${API_BASE_URL}/finance`;

const EMPTY_CATEGORIES: FinanceCategory[] = [];
const EMPTY_ACCOUNTS: FinanceAccount[] = [];
const EMPTY_TRANSACTIONS: FinanceTransaction[] = [];
const EMPTY_NET_WORTH: NetWorthSnapshot[] = [];
const EMPTY_RECURRING_BILLS: RecurringBill[] = [];
const EMPTY_GOALS: FinanceGoal[] = [];

interface ResourceState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

function useFinanceQueryState<T>(
  query: ReturnType<typeof useQuery<T>>,
  fallbackData: T,
  errorMessage: string,
): ResourceState<T> {
  const queryRefetch = query.refetch;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? fallbackData,
    loading: query.isLoading || (query.isFetching && query.data === undefined),
    error: query.error ? apiErrorDetail(query.error, errorMessage) : null,
    refetch,
  };
}

export function useFinanceSummary(month: string): ResourceState<FinanceSummary | null> {
  const { space } = useFinanceSpace();
  const query = useQuery<FinanceSummary>({
    queryKey: queryKeys.finance.summary(space, month),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceSummary>(`${FINANCE_BASE_URL}/summary`, {
        params: { month, space },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, null, 'No se pudo cargar el resumen del mes.');
}

export function useFinanceCategories(): ResourceState<FinanceCategory[]> {
  const { space } = useFinanceSpace();
  const query = useQuery<FinanceCategory[]>({
    queryKey: queryKeys.finance.categories(space),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceCategory[]>(`${FINANCE_BASE_URL}/categories`, { params: { space }, signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_CATEGORIES, 'No se pudieron cargar las categorías.');
}

export function useFinanceAccounts(): ResourceState<FinanceAccount[]> {
  const { space } = useFinanceSpace();
  const query = useQuery<FinanceAccount[]>({
    queryKey: queryKeys.finance.accounts(space),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceAccount[]>(`${FINANCE_BASE_URL}/accounts`, { params: { space }, signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_ACCOUNTS, 'No se pudieron cargar las cuentas.');
}

export function useFinanceTransactions(filters: TransactionFilters = {}): ResourceState<FinanceTransaction[]> {
  const { space } = useFinanceSpace();
  const { month, category_id: categoryId, account_id: accountId, limit } = filters;
  const normalizedFilters = useMemo<TransactionFilters>(
    () => ({ month, category_id: categoryId, account_id: accountId, limit }),
    [month, categoryId, accountId, limit],
  );

  const query = useQuery<FinanceTransaction[]>({
    queryKey: queryKeys.finance.transactions(space, normalizedFilters),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceTransaction[]>(`${FINANCE_BASE_URL}/transactions`, {
        params: { ...normalizedFilters, space },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_TRANSACTIONS, 'No se pudieron cargar las transacciones.');
}

export function useFinanceNetWorth(limit = 24): ResourceState<NetWorthSnapshot[]> {
  const { space } = useFinanceSpace();
  const query = useQuery<NetWorthSnapshot[]>({
    queryKey: queryKeys.finance.netWorth(space, limit),
    queryFn: async ({ signal }) => {
      const response = await axios.get<NetWorthSnapshot[]>(`${FINANCE_BASE_URL}/net-worth`, {
        params: { limit, space },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_NET_WORTH, 'No se pudieron cargar los patrimonios.');
}

export function useFinanceRecurringBills(includeInactive = false): ResourceState<RecurringBill[]> {
  const { space } = useFinanceSpace();
  const query = useQuery<RecurringBill[]>({
    queryKey: queryKeys.finance.recurringBills(space, includeInactive),
    queryFn: async ({ signal }) => {
      const response = await axios.get<RecurringBill[]>(`${FINANCE_BASE_URL}/recurring-bills`, {
        params: { include_inactive: includeInactive, space },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_RECURRING_BILLS, 'No se pudieron cargar los pagos recurrentes.');
}

export function useFinanceGoals(): ResourceState<FinanceGoal[]> {
  const { space } = useFinanceSpace();
  const query = useQuery<FinanceGoal[]>({
    queryKey: queryKeys.finance.goals(space),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceGoal[]>(`${FINANCE_BASE_URL}/goals`, { params: { space }, signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_GOALS, 'No se pudieron cargar las metas.');
}

// -- Plain PUT functions (preserved for direct callers) ---------------------

export async function putTransaction(
  payload: TransactionPayload,
  space = DEFAULT_SPACE,
): Promise<FinanceTransaction> {
  const response = await axios.put<FinanceTransaction>(`${FINANCE_BASE_URL}/transactions`, payload, { params: { space } });
  return response.data;
}

export async function putBudget(
  payload: BudgetPayload,
  space = DEFAULT_SPACE,
): Promise<FinanceBudget> {
  const response = await axios.put<FinanceBudget>(`${FINANCE_BASE_URL}/budgets`, payload, { params: { space } });
  return response.data;
}

export async function putNetWorthSnapshot(
  payload: NetWorthPayload,
  space = DEFAULT_SPACE,
): Promise<NetWorthSnapshot> {
  const response = await axios.put<NetWorthSnapshot>(`${FINANCE_BASE_URL}/net-worth`, payload, { params: { space } });
  return response.data;
}

export async function putRecurringBill(
  payload: RecurringBillPayload,
  space = DEFAULT_SPACE,
): Promise<RecurringBill> {
  const response = await axios.put<RecurringBill>(`${FINANCE_BASE_URL}/recurring-bills`, payload, { params: { space } });
  return response.data;
}

export async function putRecurringBillPayment(
  payload: RecurringBillPaymentPayload,
  space = DEFAULT_SPACE,
): Promise<RecurringBillPayment> {
  const response = await axios.put<RecurringBillPayment>(`${FINANCE_BASE_URL}/recurring-bills/payments`, payload, { params: { space } });
  return response.data;
}

export async function putGoal(
  payload: GoalPayload,
  space = DEFAULT_SPACE,
): Promise<FinanceGoal> {
  const response = await axios.put<FinanceGoal>(`${FINANCE_BASE_URL}/goals`, payload, { params: { space } });
  return response.data;
}

// -- Mutation hooks with targeted cache invalidation ------------------------

export function usePutTransactionMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putTransaction>[0]) => putTransaction(payload, space),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.transactionsAll(space) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries(space) }),
      ]);
    },
  });
}

export function usePutBudgetMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putBudget>[0]) => putBudget(payload, space),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries(space) });
    },
  });
}

export function usePutNetWorthSnapshotMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putNetWorthSnapshot>[0]) => putNetWorthSnapshot(payload, space),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.netWorthAll(space) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries(space) }),
      ]);
    },
  });
}

export function usePutRecurringBillMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putRecurringBill>[0]) => putRecurringBill(payload, space),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.recurringBillsAll(space) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries(space) }),
      ]);
    },
  });
}

export function usePutRecurringBillPaymentMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putRecurringBillPayment>[0]) => putRecurringBillPayment(payload, space),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.recurringBillsAll(space) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries(space) }),
      ]);
    },
  });
}

export function usePutGoalMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: (payload: Parameters<typeof putGoal>[0]) => putGoal(payload, space),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.goals(space) });
    },
  });
}

// -- Trend and auto-categorization -------------------------------------------

/** Last `months` months ending at `month`. Resolves with an error when the endpoint is unavailable. */
export function useFinanceTrend(month: string, months = 6): ResourceState<FinanceTrend | null> {
  const { space } = useFinanceSpace();
  const query = useQuery<FinanceTrend>({
    queryKey: financeKeys.trend(space, month, months),
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceTrend>(`${FINANCE_BASE_URL}/trend`, {
        params: { space, months, end: month },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, null, 'No se pudo cargar la tendencia.');
}

/** Categorizes the month's uncategorized rows with the saved rules. */
export function useCategorizeMutation(month: string) {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: async () => {
      const response = await axios.post<CategorizeResult>(`${FINANCE_BASE_URL}/categorize`, null, {
        params: { space, month },
      });
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.finance.all(space) }),
  });
}

/** Teaches a merchant rule and categorizes the uncategorized rows that match it. */
export function usePutCategoryRuleMutation() {
  const queryClient = useQueryClient();
  const { space } = useFinanceSpace();
  return useMutation({
    mutationFn: async (payload: CategoryRulePayload) => {
      const response = await axios.put<CategoryRuleResult>(`${FINANCE_BASE_URL}/category-rules`, payload, {
        params: { space },
      });
      return response.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.finance.all(space) }),
  });
}
