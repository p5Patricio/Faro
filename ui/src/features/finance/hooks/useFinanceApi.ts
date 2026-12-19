import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../../lib/apiBase.ts';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { queryKeys } from '../../../lib/queryKeys.ts';
import type {
  BudgetPayload,
  FinanceAccount,
  FinanceBudget,
  FinanceCategory,
  FinanceGoal,
  FinanceSummary,
  FinanceTransaction,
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
  const query = useQuery<FinanceSummary>({
    queryKey: queryKeys.finance.summary(month),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceSummary>(`${FINANCE_BASE_URL}/summary`, {
        params: { month },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, null, 'No se pudo cargar el resumen del mes.');
}

export function useFinanceCategories(): ResourceState<FinanceCategory[]> {
  const query = useQuery<FinanceCategory[]>({
    queryKey: queryKeys.finance.categories(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceCategory[]>(`${FINANCE_BASE_URL}/categories`, { signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_CATEGORIES, 'No se pudieron cargar las categorías.');
}

export function useFinanceAccounts(): ResourceState<FinanceAccount[]> {
  const query = useQuery<FinanceAccount[]>({
    queryKey: queryKeys.finance.accounts(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceAccount[]>(`${FINANCE_BASE_URL}/accounts`, { signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_ACCOUNTS, 'No se pudieron cargar las cuentas.');
}

export function useFinanceTransactions(filters: TransactionFilters = {}): ResourceState<FinanceTransaction[]> {
  const { month, category_id: categoryId, account_id: accountId, limit } = filters;
  const normalizedFilters = useMemo<TransactionFilters>(
    () => ({ month, category_id: categoryId, account_id: accountId, limit }),
    [month, categoryId, accountId, limit],
  );

  const query = useQuery<FinanceTransaction[]>({
    queryKey: queryKeys.finance.transactions(normalizedFilters),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceTransaction[]>(`${FINANCE_BASE_URL}/transactions`, {
        params: normalizedFilters,
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_TRANSACTIONS, 'No se pudieron cargar las transacciones.');
}

export function useFinanceNetWorth(limit = 24): ResourceState<NetWorthSnapshot[]> {
  const query = useQuery<NetWorthSnapshot[]>({
    queryKey: queryKeys.finance.netWorth(limit),
    queryFn: async ({ signal }) => {
      const response = await axios.get<NetWorthSnapshot[]>(`${FINANCE_BASE_URL}/net-worth`, {
        params: { limit },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_NET_WORTH, 'No se pudieron cargar los patrimonios.');
}

export function useFinanceRecurringBills(includeInactive = false): ResourceState<RecurringBill[]> {
  const query = useQuery<RecurringBill[]>({
    queryKey: queryKeys.finance.recurringBills(includeInactive),
    queryFn: async ({ signal }) => {
      const response = await axios.get<RecurringBill[]>(`${FINANCE_BASE_URL}/recurring-bills`, {
        params: { include_inactive: includeInactive },
        signal,
      });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_RECURRING_BILLS, 'No se pudieron cargar los pagos recurrentes.');
}

export function useFinanceGoals(): ResourceState<FinanceGoal[]> {
  const query = useQuery<FinanceGoal[]>({
    queryKey: queryKeys.finance.goals(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<FinanceGoal[]>(`${FINANCE_BASE_URL}/goals`, { signal });
      return response.data;
    },
  });

  return useFinanceQueryState(query, EMPTY_GOALS, 'No se pudieron cargar las metas.');
}

// -- Plain PUT functions (preserved for direct callers) ---------------------

export async function putTransaction(payload: TransactionPayload): Promise<FinanceTransaction> {
  const response = await axios.put<FinanceTransaction>(`${FINANCE_BASE_URL}/transactions`, payload);
  return response.data;
}

export async function putBudget(payload: BudgetPayload): Promise<FinanceBudget> {
  const response = await axios.put<FinanceBudget>(`${FINANCE_BASE_URL}/budgets`, payload);
  return response.data;
}

export async function putNetWorthSnapshot(payload: NetWorthPayload): Promise<NetWorthSnapshot> {
  const response = await axios.put<NetWorthSnapshot>(`${FINANCE_BASE_URL}/net-worth`, payload);
  return response.data;
}

export async function putRecurringBill(payload: RecurringBillPayload): Promise<RecurringBill> {
  const response = await axios.put<RecurringBill>(`${FINANCE_BASE_URL}/recurring-bills`, payload);
  return response.data;
}

export async function putRecurringBillPayment(
  payload: RecurringBillPaymentPayload,
): Promise<RecurringBillPayment> {
  const response = await axios.put<RecurringBillPayment>(`${FINANCE_BASE_URL}/recurring-bills/payments`, payload);
  return response.data;
}

export async function putGoal(payload: GoalPayload): Promise<FinanceGoal> {
  const response = await axios.put<FinanceGoal>(`${FINANCE_BASE_URL}/goals`, payload);
  return response.data;
}

// -- Mutation hooks with targeted cache invalidation ------------------------

export function usePutTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putTransaction,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.transactionsAll() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries() }),
      ]);
    },
  });
}

export function usePutBudgetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putBudget,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries() });
    },
  });
}

export function usePutNetWorthSnapshotMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putNetWorthSnapshot,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.netWorthAll() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries() }),
      ]);
    },
  });
}

export function usePutRecurringBillMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putRecurringBill,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.recurringBillsAll() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries() }),
      ]);
    },
  });
}

export function usePutRecurringBillPaymentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putRecurringBillPayment,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.recurringBillsAll() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.finance.summaries() }),
      ]);
    },
  });
}

export function usePutGoalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: putGoal,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.goals() });
    },
  });
}
