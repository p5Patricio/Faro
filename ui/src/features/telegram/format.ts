export interface RuleMeta {
  label: string;
  description: string;
}

const RULE_META_BY_KIND: Record<string, RuleMeta> = {
  job_failure: {
    label: 'Fallo de tarea programada',
    description: 'Avisa cuando alguna tarea automática falla durante su ejecución.',
  },
  signal_transition: {
    label: 'Cambio de señal',
    description: 'Notifica cuando el modelo cambia la señal de un activo (BUY o SELL).',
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
  return RULE_META_BY_KIND[kind]?.description ?? 'Regla de notificación enviada por Telegram.';
}

export function formatNotificationKind(kind: string): string {
  return RULE_META_BY_KIND[kind]?.label ?? kind;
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
