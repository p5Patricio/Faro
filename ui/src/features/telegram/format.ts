import { actionLabel } from '../../lib/actionLabel.ts';

export interface RuleMeta {
  label: string;
  description: string;
}

export const DEFAULT_RULE_LABEL = 'Regla de notificación';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RAW_IDENTIFIER_RE = /^[a-z0-9]+(?:[_-][a-z0-9]+)+$/i;

const RULE_META_BY_KIND: Record<string, RuleMeta> = {
  job_failure: {
    label: 'Fallo de tarea programada',
    description: 'Avisa cuando alguna tarea automática falla durante su ejecución.',
  },
  signal_transition: {
    label: 'Cambio de señal',
    description: 'Notifica cuando el modelo cambia la señal de un activo (comprar o vender).',
  },
  model_degradation: {
    label: 'Degradación del modelo',
    description: 'Alerta si la precisión o el rendimiento reciente del modelo cae por debajo del umbral.',
  },
  stale_data: {
    label: 'Datos desactualizados',
    description: 'Avisa cuando los precios almacenados superan la antigüedad esperada.',
  },
};

const ABSOLUTE_ES_MX = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Absolute date-time string in neutral Mexican Spanish, or "Sin registro". */
export function formatAbsoluteEsMx(iso: string | null | undefined): string {
  if (!iso) return 'Sin registro';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Sin registro';
  return ABSOLUTE_ES_MX.format(new Date(parsed));
}

export function getRuleDescription(kind: string): string {
  return RULE_META_BY_KIND[kind.trim().toLowerCase()]?.description ?? 'Regla de notificación enviada por Telegram.';
}

export function formatRuleLabel(rule: {
  kind?: string | null;
  name?: string | null;
  id?: string | null;
}): string {
  const kindKey = rule.kind?.trim().toLowerCase() ?? '';
  if (kindKey && RULE_META_BY_KIND[kindKey]) {
    return RULE_META_BY_KIND[kindKey].label;
  }
  const candidate = rule.name?.trim() ?? '';
  if (
    candidate &&
    !UUID_RE.test(candidate) &&
    candidate !== (rule.id?.trim() ?? '') &&
    !RAW_IDENTIFIER_RE.test(candidate)
  ) {
    return candidate;
  }
  return DEFAULT_RULE_LABEL;
}

export function formatNotificationKind(kind: string): string {
  return RULE_META_BY_KIND[kind.trim().toLowerCase()]?.label ?? DEFAULT_RULE_LABEL;
}

export function formatNotificationTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed === 'Operational job failure') return 'Fallo en tarea programada';
  const signalMatch = /^(\S+)\s+signal changed to\s+(BUY|SELL|HOLD)$/i.exec(trimmed);
  if (signalMatch) {
    return `${signalMatch[1].toUpperCase()} cambió a ${actionLabel(signalMatch[2].toUpperCase())}`;
  }
  const degradedMatch = /^Model\s+\S+\s+degraded:\s*(low_accuracy|negative_edge)$/i.exec(trimmed);
  if (degradedMatch) {
    const reason =
      degradedMatch[1].toLowerCase() === 'low_accuracy'
        ? 'porcentaje de acierto bajo'
        : 'rendimiento promedio bajo';
    return `Modelo degradado: ${reason}`;
  }
  const staleMatch = /^(\S+)\s+price data is stale$/i.exec(trimmed);
  if (staleMatch) {
    return `Precios de ${staleMatch[1].toUpperCase()} desactualizados`;
  }
  return title;
}

export function formatNotificationStatus(status: string): {
  label: string;
  tone: 'good' | 'critical' | 'neutral';
} {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'sent') return { label: 'Enviada', tone: 'good' };
  if (normalized === 'failed') return { label: 'Fallida', tone: 'critical' };
  return { label: status, tone: 'neutral' };
}
