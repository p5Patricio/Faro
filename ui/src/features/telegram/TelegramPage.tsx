import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import type {
  ScheduledJob,
  SystemJobsResponse,
  TelegramNotificationRule,
  TelegramStatusResponse,
} from '../home/types.ts';
import { TelegramHeader } from './components/TelegramHeader.tsx';
import { TelegramRecentNotificationsSection } from './components/TelegramRecentNotificationsSection.tsx';
import { TelegramRulesSection } from './components/TelegramRulesSection.tsx';
import { TelegramStatusSection } from './components/TelegramStatusSection.tsx';
import { TelegramHelpCard } from './TelegramHelpCard.tsx';

/** Telegram status and rules; `embedded` demotes the title to an h2 for Ajustes. */
export function TelegramSettings({ embedded = false }: { embedded?: boolean } = {}) {
  const queryClient = useQueryClient();
  const [pendingRuleIds, setPendingRuleIds] = useState<Set<string>>(() => new Set());
  const [ruleErrors, setRuleErrors] = useState<Record<string, string>>({});

  const statusQuery = useQuery<TelegramStatusResponse>({
    queryKey: queryKeys.telegram.status(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<TelegramStatusResponse>(`${API_BASE_URL}/telegram/status`, { signal });
      return response.data;
    },
  });

  const jobsQuery = useQuery<SystemJobsResponse>({
    queryKey: queryKeys.system.jobs(),
    queryFn: async ({ signal }) => {
      const response = await axios.get<SystemJobsResponse>(`${API_BASE_URL}/system/jobs`, { signal });
      return response.data;
    },
  });

  const status = statusQuery.data ?? null;
  const statusLoading = statusQuery.isLoading || statusQuery.isFetching;
  const statusError = statusQuery.error
    ? apiErrorDetail(statusQuery.error, 'No se pudo consultar el estado del bot de Telegram.')
    : null;

  const jobsData = jobsQuery.data ?? null;
  const jobsLoading = jobsQuery.isLoading || jobsQuery.isFetching;
  const jobsError = jobsQuery.error
    ? apiErrorDetail(jobsQuery.error, 'No se pudo consultar el horario de sincronización.')
    : null;

  const refreshAll = useCallback(() => {
    setRuleErrors({});
    void statusQuery.refetch();
    void jobsQuery.refetch();
  }, [statusQuery, jobsQuery]);

  const telegramJob: ScheduledJob | null = useMemo(() => {
    const jobs = jobsData?.jobs ?? [];
    return jobs.find((job) => job.key === 'telegram_bot_sync') ?? null;
  }, [jobsData?.jobs]);

  const activeRulesCount = useMemo(
    () => (status?.notification_rules ?? []).filter((rule) => rule.enabled).length,
    [status?.notification_rules],
  );

  const toggleRuleMutation = useMutation({
    mutationFn: async ({ ruleId, enabled }: { ruleId: string; previousEnabled: boolean; enabled: boolean }) => {
      const response = await axios.put<TelegramNotificationRule>(
        `${API_BASE_URL}/telegram/rules/${encodeURIComponent(ruleId)}`,
        { enabled },
      );
      return response.data;
    },
    onMutate: async ({ ruleId, enabled }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.telegram.status() });
      setPendingRuleIds((prev) => {
        const next = new Set(prev);
        next.add(ruleId);
        return next;
      });
      setRuleErrors((prev) => {
        if (!(ruleId in prev)) return prev;
        const next = { ...prev };
        delete next[ruleId];
        return next;
      });
      queryClient.setQueryData<TelegramStatusResponse>(queryKeys.telegram.status(), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          notification_rules: prev.notification_rules.map((item) =>
            item.id === ruleId ? { ...item, enabled } : item,
          ),
        };
      });
    },
    onSuccess: (updatedRule) => {
      queryClient.setQueryData<TelegramStatusResponse>(queryKeys.telegram.status(), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          notification_rules: prev.notification_rules.map((item) =>
            item.id === updatedRule.id ? updatedRule : item,
          ),
        };
      });
    },
    onError: (caught, { ruleId, previousEnabled }) => {
      const message = apiErrorDetail(
        caught,
        'No se pudo actualizar la regla. Se restauró su estado anterior.',
      );
      queryClient.setQueryData<TelegramStatusResponse>(queryKeys.telegram.status(), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          notification_rules: prev.notification_rules.map((item) =>
            item.id === ruleId ? { ...item, enabled: previousEnabled } : item,
          ),
        };
      });
      setRuleErrors((prev) => ({ ...prev, [ruleId]: message }));
    },
    onSettled: (_data, _error, { ruleId }) => {
      setPendingRuleIds((prev) => {
        const next = new Set(prev);
        next.delete(ruleId);
        return next;
      });
    },
  });

  const mutateToggleRule = toggleRuleMutation.mutate;
  const handleToggleRule = useCallback(
    (rule: TelegramNotificationRule, nextEnabled: boolean) => {
      mutateToggleRule({ ruleId: rule.id, previousEnabled: rule.enabled, enabled: nextEnabled });
    },
    [mutateToggleRule],
  );

  const isRefreshing = statusLoading || jobsLoading;

  return (
    <div className="space-y-5">
      <TelegramHeader
        status={status}
        statusError={statusError}
        isRefreshing={isRefreshing}
        onRefresh={refreshAll}
        embedded={embedded}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:items-start">
        {/* (a) Estado */}
        <TelegramStatusSection
          status={status}
          statusLoading={statusLoading}
          telegramJob={telegramJob}
          jobsLoading={jobsLoading}
          jobsError={jobsError}
        />

        {/* (b) Reglas de notificación */}
        <TelegramRulesSection
          status={status}
          statusLoading={statusLoading}
          activeRulesCount={activeRulesCount}
          pendingRuleIds={pendingRuleIds}
          ruleErrors={ruleErrors}
          onToggleRule={handleToggleRule}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:items-start">
        {/* (c) Notificaciones recientes */}
        <TelegramRecentNotificationsSection status={status} statusLoading={statusLoading} />

        {/* (d) Cómo usar el bot */}
        <TelegramHelpCard />
      </div>
    </div>
  );
}

export function TelegramPage() {
  return <TelegramSettings />;
}
