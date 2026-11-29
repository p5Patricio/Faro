import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBellCog,
  IconBellRinging,
  IconCheck,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconKeyOff,
  IconMessageCheck,
  IconRefresh,
  IconRepeat,
  IconSparkles,
} from '@tabler/icons-react';
// Official Telegram logo fetched via https://api.svgl.app?search=telegram
// Source: https://svgl.app/library/telegram.svg — brand logo belongs to Telegram.
import telegramLogo from '../../assets/brands/telegram.svg';
import Counter from '../../components/reactbits/Counter.tsx';
import SquishSwitch from '../../components/reactbits/SquishSwitch.tsx';
import WarmTooltip from '../../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { API_BASE_URL } from '../../lib/apiBase.ts';
import { formatRelativeTimeEs, splitCountdown } from '../home/format.ts';
import type {
  ScheduledJob,
  SystemJobsResponse,
  TelegramNotificationRule,
  TelegramStatusResponse,
} from '../home/types.ts';
import {
  formatAbsoluteEsMx,
  formatNotificationKind,
  formatNotificationStatus,
  getRuleDescription,
} from './format.ts';
import { TelegramHelpCard } from './TelegramHelpCard.tsx';

function extractApiError(caught: unknown, fallback: string): string {
  const detail = axios.isAxiosError(caught)
    ? (caught.response?.data as { detail?: unknown } | undefined)?.detail
    : undefined;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}

export function TelegramPage() {
  const [status, setStatus] = useState<TelegramStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [jobsData, setJobsData] = useState<SystemJobsResponse | null>(null);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const [pendingRuleIds, setPendingRuleIds] = useState<Set<string>>(() => new Set());
  const [ruleErrors, setRuleErrors] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const statusReqId = useRef(0);
  const jobsReqId = useRef(0);

  const fetchStatus = useCallback(async () => {
    const reqId = ++statusReqId.current;
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await axios.get<TelegramStatusResponse>(`${API_BASE_URL}/telegram/status`);
      if (reqId !== statusReqId.current) return;
      setStatus(response.data);
      setRuleErrors({});
    } catch (caught) {
      if (reqId !== statusReqId.current) return;
      setStatusError(extractApiError(caught, 'No se pudo consultar el estado del bot de Telegram.'));
    } finally {
      if (reqId === statusReqId.current) setStatusLoading(false);
    }
  }, []);

  const fetchJobs = useCallback(async () => {
    const reqId = ++jobsReqId.current;
    setJobsLoading(true);
    setJobsError(null);
    try {
      const response = await axios.get<SystemJobsResponse>(`${API_BASE_URL}/system/jobs`);
      if (reqId !== jobsReqId.current) return;
      setJobsData(response.data);
    } catch (caught) {
      if (reqId !== jobsReqId.current) return;
      setJobsError(extractApiError(caught, 'No se pudo consultar el horario de sincronización.'));
    } finally {
      if (reqId === jobsReqId.current) setJobsLoading(false);
    }
  }, []);

  const refreshAll = useCallback(() => {
    void fetchStatus();
    void fetchJobs();
  }, [fetchStatus, fetchJobs]);

  useEffect(() => {
    const statusCounter = statusReqId;
    const jobsCounter = jobsReqId;
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      void fetchStatus();
      void fetchJobs();
    });
    return () => {
      disposed = true;
      statusCounter.current += 1;
      jobsCounter.current += 1;
    };
  }, [fetchStatus, fetchJobs]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const telegramJob: ScheduledJob | null = useMemo(() => {
    const jobs = jobsData?.jobs ?? [];
    return jobs.find((job) => job.key === 'telegram_bot_sync') ?? null;
  }, [jobsData?.jobs]);

  const countdown = useMemo(
    () => splitCountdown(telegramJob?.next_run_at, nowMs),
    [telegramJob?.next_run_at, nowMs],
  );
  const paddedCountdown = `${String(countdown.hours).padStart(2, '0')}:${String(countdown.minutes).padStart(2, '0')}:${String(countdown.seconds).padStart(2, '0')}`;

  const activeRulesCount = useMemo(
    () => (status?.notification_rules ?? []).filter((rule) => rule.enabled).length,
    [status?.notification_rules],
  );

  const handleToggleRule = useCallback(
    async (rule: TelegramNotificationRule, nextEnabled: boolean) => {
      const previousEnabled = rule.enabled;

      setPendingRuleIds((prev) => {
        const next = new Set(prev);
        next.add(rule.id);
        return next;
      });
      setRuleErrors((prev) => {
        if (!(rule.id in prev)) return prev;
        const next = { ...prev };
        delete next[rule.id];
        return next;
      });
      setStatus((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          notification_rules: prev.notification_rules.map((item) =>
            item.id === rule.id ? { ...item, enabled: nextEnabled } : item,
          ),
        };
      });

      try {
        const response = await axios.put<TelegramNotificationRule>(
          `${API_BASE_URL}/telegram/rules/${encodeURIComponent(rule.id)}`,
          { enabled: nextEnabled },
        );
        setStatus((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            notification_rules: prev.notification_rules.map((item) =>
              item.id === rule.id ? response.data : item,
            ),
          };
        });
      } catch (caught) {
        const message = extractApiError(
          caught,
          'No se pudo actualizar la regla. Se restauró su estado anterior.',
        );
        setStatus((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            notification_rules: prev.notification_rules.map((item) =>
              item.id === rule.id ? { ...item, enabled: previousEnabled } : item,
            ),
          };
        });
        setRuleErrors((prev) => ({ ...prev, [rule.id]: message }));
      } finally {
        setPendingRuleIds((prev) => {
          const next = new Set(prev);
          next.delete(rule.id);
          return next;
        });
      }
    },
    [],
  );

  const isRefreshing = statusLoading || jobsLoading;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 rounded-xl border border-hairline/70 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div className="flex items-center gap-4">
          <WarmTooltip
            content="Integración con Telegram para alertas y registro rápido de finanzas."
            side="bottom"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Logotipo oficial de Telegram"
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline/70 bg-surface-2 p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <img src={telegramLogo} alt="" aria-hidden="true" className="h-8 w-8 object-contain" />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <h1 id="telegram-heading" className="font-display text-2xl font-semibold text-ink md:text-3xl">
              Bot de Telegram
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Estado de sincronización, reglas de notificación y formato para registrar movimientos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <IconButton
            aria-label="Actualizar estado del bot"
            tooltip="Actualizar estado, reglas y próxima sincronización"
            disabled={isRefreshing}
            onClick={refreshAll}
            icon={
              <IconRefresh
                aria-hidden="true"
                size={18}
                stroke={1.75}
                className={isRefreshing ? 'animate-spin' : undefined}
              />
            }
          />
        </div>
      </header>

      {status && !status.configured ? (
        <aside
          role="status"
          aria-label="Configuración requerida del bot de Telegram"
          className="flex items-start gap-3 rounded-xl border border-status-warning/50 bg-status-warning/10 p-4 text-sm text-ink"
        >
          <WarmTooltip
            content="Falta configurar TELEGRAM_BOT_TOKEN en el archivo .env."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Bot sin token configurado"
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-status-warning/40 bg-surface text-status-warning focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconKeyOff aria-hidden="true" size={18} stroke={1.75} />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <p className="font-semibold text-ink">El bot de Telegram no está configurado</p>
            <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-secondary">
              Define <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">TELEGRAM_BOT_TOKEN</code>{' '}
              (y <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">TELEGRAM_CHAT_ID</code>)
              en tu archivo <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">.env</code>{' '}
              y reinicia el servidor local para habilitar las alertas y la sincronización de gastos. Por
              seguridad, el token nunca se expone en la interfaz.
            </p>
          </div>
        </aside>
      ) : null}

      {statusError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-critical/50 bg-status-critical/10 p-4 text-sm text-ink"
        >
          <div className="flex items-center gap-2.5 text-status-critical">
            <WarmTooltip
              content="Error al consultar el estado del bot."
              side="top"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <span
                tabIndex={0}
                aria-label="Error de conexión"
                className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
              >
                <IconAlertTriangle aria-hidden="true" size={18} stroke={1.75} />
              </span>
            </WarmTooltip>
            <span className="text-ink">{statusError}</span>
          </div>

          <WarmTooltip
            content="Volver a consultar el estado del bot"
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-cobalt/60 hover:text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconRefresh aria-hidden="true" size={14} stroke={1.75} />
              Reintentar
            </button>
          </WarmTooltip>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 xl:items-start">
      {/* (a) Estado */}
      <section
        aria-labelledby="telegram-status-heading"
        className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="telegram-status-heading" className="text-base font-semibold text-ink">
            Estado
          </h2>
          {status?.as_of ? (
            <span className="text-xs text-ink-muted">
              Consultado {formatRelativeTimeEs(status.as_of, nowMs)}
            </span>
          ) : null}
        </div>

        {statusLoading && !status ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-24 animate-pulse rounded-lg border border-hairline/50 bg-surface-2"
              />
            ))}
          </div>
        ) : status ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
            <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">Configuración</span>
                <WarmTooltip
                  content={
                    status.configured
                      ? 'TELEGRAM_BOT_TOKEN está presente en el entorno.'
                      : 'TELEGRAM_BOT_TOKEN no está definido en .env.'
                  }
                  side="top"
                  surfaceColor="var(--color-ink)"
                  inkColor="var(--color-canvas)"
                >
                  <span
                    tabIndex={0}
                    aria-label={status.configured ? 'Bot configurado' : 'Bot no configurado'}
                    className={`inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 ${
                      status.configured ? 'text-status-good' : 'text-status-warning'
                    }`}
                  >
                    {status.configured ? (
                      <IconCircleCheck aria-hidden="true" size={18} stroke={1.75} />
                    ) : (
                      <IconCircleX aria-hidden="true" size={18} stroke={1.75} />
                    )}
                  </span>
                </WarmTooltip>
              </div>
              <p
                className={`mt-2 text-lg font-semibold ${
                  status.configured ? 'text-status-good' : 'text-status-warning'
                }`}
              >
                {status.configured ? 'Configurado' : 'No configurado'}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {status.configured ? 'Token detectado en el servidor' : 'Falta TELEGRAM_BOT_TOKEN'}
              </p>
            </div>

            <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">Última sincronización</span>
                <WarmTooltip
                  content="Fecha y hora del último lote de sincronización del bot."
                  side="top"
                  surfaceColor="var(--color-ink)"
                  inkColor="var(--color-canvas)"
                >
                  <span
                    tabIndex={0}
                    aria-label="Información de última sincronización"
                    className="inline-flex items-center text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                  >
                    <IconClock aria-hidden="true" size={18} stroke={1.75} />
                  </span>
                </WarmTooltip>
              </div>
              <p className="mt-2 text-lg font-semibold text-ink">
                {formatRelativeTimeEs(status.last_sync_at, nowMs)}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">
                {formatAbsoluteEsMx(status.last_sync_at)}
              </p>
            </div>

            <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">Sincronizaciones (7 d)</span>
                <WarmTooltip
                  content="Número de ejecuciones del bot registradas en los últimos 7 días."
                  side="top"
                  surfaceColor="var(--color-ink)"
                  inkColor="var(--color-canvas)"
                >
                  <span
                    tabIndex={0}
                    aria-label="Información de sincronizaciones recientes"
                    className="inline-flex items-center text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                  >
                    <IconRepeat aria-hidden="true" size={18} stroke={1.75} />
                  </span>
                </WarmTooltip>
              </div>
              <p className="mt-2 text-lg font-semibold tabular-nums text-ink">
                {status.syncs_last_7d}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">Lotes procesados en 7 días</p>
            </div>

            <div className="rounded-lg border border-hairline/60 bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">Mensajes importados (7 d)</span>
                <WarmTooltip
                  content="Movimientos financieros válidos guardados desde Telegram en los últimos 7 días."
                  side="top"
                  surfaceColor="var(--color-ink)"
                  inkColor="var(--color-canvas)"
                >
                  <span
                    tabIndex={0}
                    aria-label="Información de mensajes importados"
                    className="inline-flex items-center text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                  >
                    <IconMessageCheck aria-hidden="true" size={18} stroke={1.75} />
                  </span>
                </WarmTooltip>
              </div>
              <p className="mt-2 text-lg font-semibold tabular-nums text-ink">
                {status.messages_imported_last_7d}
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">Registros aplicados al libro</p>
            </div>
          </div>
        ) : null}

        {/* Próxima sincronización (reusing GET /api/system/jobs telegram_bot_sync + React Bits Counter) */}
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-hairline/60 bg-inset p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <WarmTooltip
              content="Tiempo restante hasta la siguiente consulta programada del bot."
              side="top"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <span
                tabIndex={0}
                aria-label="Próxima sincronización programada"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
              >
                <IconSparkles aria-hidden="true" size={18} stroke={1.75} />
              </span>
            </WarmTooltip>

            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Próxima sincronización
              </p>
              {jobsError ? (
                <p className="mt-1 text-xs text-status-critical">{jobsError}</p>
              ) : jobsLoading && !telegramJob ? (
                <div className="mt-1.5 h-5 w-44 animate-pulse rounded bg-surface-2" />
              ) : telegramJob ? (
                <>
                  <p className="mt-0.5 text-sm font-semibold text-ink">{telegramJob.label}</p>
                  <p className="text-xs text-ink-secondary">
                    {telegramJob.schedule_text} · programada para {formatAbsoluteEsMx(telegramJob.next_run_at)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-ink-secondary">
                  No se encontró la tarea programada de sincronización del bot.
                </p>
              )}
            </div>
          </div>

          {!jobsError && telegramJob ? (
            <div
              aria-label={`Cuenta regresiva para la próxima sincronización: ${paddedCountdown}`}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-hairline/70 bg-surface px-3.5 py-2 text-ink sm:self-auto"
            >
              <Counter
                value={countdown.hours}
                minDigits={2}
                format={{ useGrouping: false }}
                duration={0.45}
                bounce={0.1}
                intro={false}
                motionBlur={false}
                fontSize="1.25rem"
                fontWeight={600}
                textColor="var(--color-ink)"
              />
              <span aria-hidden="true" className="text-base font-semibold text-ink-muted">
                :
              </span>
              <Counter
                value={countdown.minutes}
                minDigits={2}
                format={{ useGrouping: false }}
                duration={0.45}
                bounce={0.1}
                intro={false}
                motionBlur={false}
                fontSize="1.25rem"
                fontWeight={600}
                textColor="var(--color-ink)"
              />
              <span aria-hidden="true" className="text-base font-semibold text-ink-muted">
                :
              </span>
              <Counter
                value={countdown.seconds}
                minDigits={2}
                format={{ useGrouping: false }}
                duration={0.45}
                bounce={0.1}
                intro={false}
                motionBlur={false}
                fontSize="1.25rem"
                fontWeight={600}
                textColor="var(--color-beam)"
              />
            </div>
          ) : null}
        </div>
      </section>

      {/* (b) Reglas de notificación */}
      <section
        aria-labelledby="telegram-rules-heading"
        className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <WarmTooltip
              content="Activa o desactiva qué alertas operativas envía Faro a tu chat de Telegram."
              side="top"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <span
                tabIndex={0}
                aria-label="Configuración de reglas de notificación"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
              >
                <IconBellCog aria-hidden="true" size={18} stroke={1.75} />
              </span>
            </WarmTooltip>
            <div>
              <h2 id="telegram-rules-heading" className="text-base font-semibold text-ink">
                Reglas de notificación
              </h2>
              <p className="text-xs text-ink-secondary">
                Cada cambio se guarda al instante en la base de datos.
              </p>
            </div>
          </div>

          {status ? (
            <span className="rounded-full border border-hairline/60 bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-secondary">
              {activeRulesCount} de {status.notification_rules.length} activas
            </span>
          ) : null}
        </div>

        {statusLoading && !status ? (
          <div className="mt-4 space-y-2.5">
            {[0, 1, 2].map((slot) => (
              <div
                key={slot}
                className="h-16 animate-pulse rounded-lg border border-hairline/50 bg-surface-2"
              />
            ))}
          </div>
        ) : !status || status.notification_rules.length === 0 ? (
          <p className="mt-4 rounded-lg border border-hairline/50 bg-surface-2/60 p-4 text-sm text-ink-secondary">
            No hay reglas de notificación de Telegram registradas por ahora.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-hairline/50 rounded-lg border border-hairline/60 bg-surface-2/40">
            {status.notification_rules.map((rule) => {
              const isPending = pendingRuleIds.has(rule.id);
              const ruleError = ruleErrors[rule.id];
              const switchActionLabel = `${rule.enabled ? 'Desactivar' : 'Activar'} regla ${rule.name}`;

              return (
                <li key={rule.id} className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{rule.name}</span>
                        <span className="rounded bg-inset px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                          {rule.kind}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {getRuleDescription(rule.kind)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
                      <span
                        className={`text-xs font-medium ${
                          rule.enabled ? 'text-status-good' : 'text-ink-muted'
                        }`}
                      >
                        {isPending ? 'Guardando…' : rule.enabled ? 'Activa' : 'Inactiva'}
                      </span>

                      <WarmTooltip
                        content={switchActionLabel}
                        side="left"
                        surfaceColor="var(--color-ink)"
                        inkColor="var(--color-canvas)"
                      >
                        <span className="inline-flex items-center">
                          <SquishSwitch
                            checked={rule.enabled}
                            disabled={isPending}
                            onChange={(next) => void handleToggleRule(rule, next)}
                            ariaLabel={switchActionLabel}
                            width={52}
                            height={28}
                            radius={14}
                            trackColor="var(--color-inset)"
                            trackOnColor="var(--color-cobalt)"
                            thumbColor="var(--color-ink-muted)"
                            thumbOnColor="var(--color-surface)"
                          />
                        </span>
                      </WarmTooltip>
                    </div>
                  </div>

                  {ruleError ? (
                    <div
                      role="alert"
                      className="mt-2.5 flex items-center gap-2 rounded-lg border border-status-critical/40 bg-status-critical/10 px-3 py-2 text-xs text-status-critical"
                    >
                      <WarmTooltip
                        content="No se pudo persistir este cambio."
                        side="top"
                        surfaceColor="var(--color-ink)"
                        inkColor="var(--color-canvas)"
                      >
                        <span
                          tabIndex={0}
                          aria-label="Error al guardar regla"
                          className="inline-flex shrink-0 items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
                        >
                          <IconAlertCircle aria-hidden="true" size={15} stroke={1.75} />
                        </span>
                      </WarmTooltip>
                      <span className="text-ink">{ruleError}</span>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:items-start">
      {/* (c) Notificaciones recientes */}
      <section
        aria-labelledby="telegram-recent-heading"
        className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
      >
        <div className="flex items-center gap-3">
          <WarmTooltip
            content="Historial de las últimas alertas intentadas o enviadas por Telegram."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Historial de notificaciones recientes"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconBellRinging aria-hidden="true" size={18} stroke={1.75} />
            </span>
          </WarmTooltip>
          <div>
            <h2 id="telegram-recent-heading" className="text-base font-semibold text-ink">
              Notificaciones recientes
            </h2>
            <p className="text-xs text-ink-secondary">Últimas alertas enviadas al chat configurado.</p>
          </div>
        </div>

        {statusLoading && !status ? (
          <div className="mt-4 h-28 animate-pulse rounded-lg border border-hairline/50 bg-surface-2" />
        ) : !status || status.recent_notifications.length === 0 ? (
          <p className="mt-4 rounded-lg border border-hairline/50 bg-surface-2/60 p-4 text-sm text-ink-secondary">
            Aún no hay notificaciones enviadas por Telegram.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-hairline/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-inset text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                <tr>
                  <th scope="col" className="px-3.5 py-2.5">
                    Fecha
                  </th>
                  <th scope="col" className="px-3.5 py-2.5">
                    Regla
                  </th>
                  <th scope="col" className="px-3.5 py-2.5">
                    Mensaje
                  </th>
                  <th scope="col" className="px-3.5 py-2.5 text-right">
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline/50 bg-surface">
                {status.recent_notifications.map((item, idx) => {
                  const badge = formatNotificationStatus(item.status);
                  const badgeClass =
                    badge.tone === 'good'
                      ? 'border-status-good/40 bg-status-good/10 text-status-good'
                      : badge.tone === 'critical'
                        ? 'border-status-critical/40 bg-status-critical/10 text-status-critical'
                        : 'border-hairline bg-surface-2 text-ink-secondary';

                  return (
                    <tr
                      key={`${item.created_at ?? 'unknown'}-${item.kind}-${idx}`}
                      className="transition hover:bg-surface-2/50"
                    >
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        <p className="font-medium text-ink">
                          {formatRelativeTimeEs(item.created_at, nowMs)}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {formatAbsoluteEsMx(item.created_at)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-3 align-top text-ink-secondary">
                        {formatNotificationKind(item.kind)}
                      </td>
                      <td className="px-3.5 py-3 align-top text-ink">{item.title}</td>
                      <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                        <WarmTooltip
                          content={
                            badge.tone === 'good'
                              ? 'Notificación entregada correctamente.'
                              : badge.tone === 'critical'
                                ? 'No se pudo entregar esta notificación.'
                                : `Estado reportado: ${badge.label}.`
                          }
                          side="left"
                          surfaceColor="var(--color-ink)"
                          inkColor="var(--color-canvas)"
                        >
                          <span
                            tabIndex={0}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 ${badgeClass}`}
                          >
                            {badge.tone === 'good' ? (
                              <IconCheck aria-hidden="true" size={12} stroke={2} />
                            ) : badge.tone === 'critical' ? (
                              <IconAlertCircle aria-hidden="true" size={12} stroke={2} />
                            ) : null}
                            {badge.label}
                          </span>
                        </WarmTooltip>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* (d) Cómo usar el bot */}
      <TelegramHelpCard />
      </div>
    </div>
  );
}
