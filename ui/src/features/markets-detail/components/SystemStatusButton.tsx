import {
  IconAlertTriangle,
  IconChevronDown,
  IconCircleCheck,
  IconRefresh,
} from '@tabler/icons-react';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { MissingData, MissingValue } from '../../../components/ui/MissingData.tsx';
import { Popover } from '../../../components/ui/Popover.tsx';
import { alertTone, statusLabel } from '../format.ts';
import type { OperationalAlertsResponse, SystemHealthResponse } from '../types.ts';
import { InfoRow } from './MarketPrimitives.tsx';

export function SystemStatusButton({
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

function checkStatusLabel(status?: string) {
  if (!status) return null;
  const normalized = status.trim().toLowerCase();
  if (normalized === 'ok') return 'Correcto';
  if (normalized === 'degraded') return 'Con avisos';
  if (normalized === 'error') return 'Con error';
  return status;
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
        <InfoRow label="Base de datos" value={checkStatusLabel(health?.checks.database?.status) ?? <MissingValue />} />
        <InfoRow label="Estructura de tablas" value={checkStatusLabel(health?.checks.schema?.status) ?? <MissingValue />} />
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
              </div>
            );
          })}

          <details className="rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-xs text-ink-secondary">
            <summary className="cursor-pointer font-medium text-ink-muted hover:text-ink">
              Detalles técnicos
            </summary>
            <ul className="mt-2 space-y-1 font-mono text-[11px] text-ink">
              {alerts.map((alert) => (
                <li key={`code-${alert.code}-${alert.message}`}>{alert.code}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
