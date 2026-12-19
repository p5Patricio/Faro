import { actionLabel } from '../../lib/actionLabel.ts';
import type { TelegramNotificationItem } from '../home/types.ts';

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

const DAY_HEADING_ES_MX = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const DAY_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const TIME_ES_MX = new Intl.DateTimeFormat('es-MX', {
  hour: '2-digit',
  minute: '2-digit',
});

const SPANISH_ACTION_TO_CODE: Record<string, string> = {
  buy: 'BUY',
  comprar: 'BUY',
  sell: 'SELL',
  vender: 'SELL',
  hold: 'HOLD',
  mantener: 'HOLD',
};

export interface TelegramGroupedAlert {
  key: string;
  kind: string;
  status: string;
  label: string;
  singleTitle: string;
  tickers: string[];
  count: number;
  latestAt: string | null;
}

export interface TelegramNotificationDayGroup {
  dayKey: string;
  heading: string;
  alerts: TelegramGroupedAlert[];
}

/** Absolute date-time string in neutral Mexican Spanish, or "Sin registro". */
export function formatAbsoluteEsMx(iso: string | null | undefined): string {
  if (!iso) return 'Sin registro';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Sin registro';
  return ABSOLUTE_ES_MX.format(new Date(parsed));
}

/** Capitalized calendar day heading in neutral Mexican Spanish. */
export function formatDayHeadingEsMx(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha registrada';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Sin fecha registrada';
  const formatted = DAY_HEADING_ES_MX.format(new Date(parsed));
  return formatted.length > 0 ? formatted[0].toUpperCase() + formatted.slice(1) : formatted;
}

/** Short local clock time in es-MX, e.g. "14:45", or "Sin hora". */
export function formatTimeEsMx(iso: string | null | undefined): string {
  if (!iso) return 'Sin hora';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Sin hora';
  return TIME_ES_MX.format(new Date(parsed));
}

function parseAlertGroup(title: string): { alertKey: string; label: string; ticker: string | null } {
  const trimmed = title.trim();

  const staleEn = /^(\S+)\s+price data is stale$/i.exec(trimmed);
  if (staleEn) {
    return {
      alertKey: 'stale_prices',
      label: 'Precios desactualizados',
      ticker: staleEn[1].toUpperCase(),
    };
  }
  const staleEs = /^Precios de\s+(\S+)\s+desactualizados$/i.exec(trimmed);
  if (staleEs) {
    return {
      alertKey: 'stale_prices',
      label: 'Precios desactualizados',
      ticker: staleEs[1].toUpperCase(),
    };
  }

  const signalEn = /^(\S+)\s+signal changed to\s+(BUY|SELL|HOLD)$/i.exec(trimmed);
  if (signalEn) {
    const code = signalEn[2].toUpperCase();
    return {
      alertKey: `signal:${code}`,
      label: `Cambio de señal a ${actionLabel(code)}`,
      ticker: signalEn[1].toUpperCase(),
    };
  }
  const signalEs = /^(\S+)\s+cambió a\s+(BUY|SELL|HOLD|Comprar|Vender|Mantener)$/i.exec(trimmed);
  if (signalEs) {
    const code = SPANISH_ACTION_TO_CODE[signalEs[2].toLowerCase()] ?? signalEs[2].toUpperCase();
    return {
      alertKey: `signal:${code}`,
      label: `Cambio de señal a ${actionLabel(code)}`,
      ticker: signalEs[1].toUpperCase(),
    };
  }

  const degraded = /^Model\s+\S+\s+degraded:\s*(low_accuracy|negative_edge)$/i.exec(trimmed);
  if (degraded) {
    return {
      alertKey: `degraded:${degraded[1].toLowerCase()}`,
      label: formatNotificationTitle(trimmed),
      ticker: null,
    };
  }

  const formatted = formatNotificationTitle(trimmed);
  return {
    alertKey: `title:${formatted.toLowerCase()}`,
    label: formatted,
    ticker: null,
  };
}

/**
 * Groups Telegram notifications by local calendar day (newest first) and
 * collapses repeated alerts of the same kind/status within each day into a
 * single row listing every affected ticker.
 */
export function groupNotificationsByDayAndAlert(
  items: TelegramNotificationItem[],
): TelegramNotificationDayGroup[] {
  const days = new Map<
    string,
    {
      dayKey: string;
      heading: string;
      sortMs: number;
      alerts: Map<string, TelegramGroupedAlert & { latestMs: number; tickerSet: Set<string> }>;
    }
  >();

  for (const item of items) {
    const parsedMs = item.created_at ? Date.parse(item.created_at) : Number.NaN;
    const hasDate = !Number.isNaN(parsedMs);
    const dayKey = hasDate ? DAY_KEY_FORMAT.format(new Date(parsedMs)) : 'sin-fecha';
    const heading = formatDayHeadingEsMx(item.created_at);

    let day = days.get(dayKey);
    if (!day) {
      day = {
        dayKey,
        heading,
        sortMs: hasDate ? parsedMs : -Infinity,
        alerts: new Map(),
      };
      days.set(dayKey, day);
    } else if (hasDate && parsedMs > day.sortMs) {
      day.sortMs = parsedMs;
    }

    const parsed = parseAlertGroup(item.title);
    const alertKey = `${item.kind.trim().toLowerCase()}|${parsed.alertKey}|${item.status.trim().toLowerCase()}`;
    let alert = day.alerts.get(alertKey);
    if (!alert) {
      alert = {
        key: `${dayKey}:${alertKey}`,
        kind: item.kind,
        status: item.status,
        label: parsed.label,
        singleTitle: formatNotificationTitle(item.title),
        tickers: [],
        count: 0,
        latestAt: item.created_at,
        latestMs: hasDate ? parsedMs : -Infinity,
        tickerSet: new Set(),
      };
      day.alerts.set(alertKey, alert);
    } else if (hasDate && parsedMs > alert.latestMs) {
      alert.latestMs = parsedMs;
      alert.latestAt = item.created_at;
    }

    alert.count += 1;
    if (parsed.ticker && !alert.tickerSet.has(parsed.ticker)) {
      alert.tickerSet.add(parsed.ticker);
      alert.tickers.push(parsed.ticker);
    }
  }

  return Array.from(days.values())
    .sort((a, b) => b.sortMs - a.sortMs)
    .map((day) => ({
      dayKey: day.dayKey,
      heading: day.heading,
      alerts: Array.from(day.alerts.values())
        .sort((a, b) => b.latestMs - a.latestMs)
        .map(({ key, kind, status, label, singleTitle, tickers, count, latestAt }) => ({
          key,
          kind,
          status,
          label,
          singleTitle,
          tickers,
          count,
          latestAt,
        })),
    }));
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
