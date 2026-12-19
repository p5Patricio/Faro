import { IconAlertCircle, IconBellCog } from '@tabler/icons-react';
import SquishSwitch from '../../../components/reactbits/SquishSwitch.tsx';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import type { TelegramNotificationRule, TelegramStatusResponse } from '../../home/types.ts';
import { getRuleDescription } from '../format.ts';

export function TelegramRulesSection({
  status,
  statusLoading,
  activeRulesCount,
  pendingRuleIds,
  ruleErrors,
  onToggleRule,
}: {
  status: TelegramStatusResponse | null;
  statusLoading: boolean;
  activeRulesCount: number;
  pendingRuleIds: Set<string>;
  ruleErrors: Record<string, string>;
  onToggleRule: (rule: TelegramNotificationRule, nextEnabled: boolean) => void;
}) {
  return (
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
                          onChange={(next) => void onToggleRule(rule, next)}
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
  );
}
