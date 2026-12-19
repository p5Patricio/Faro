import type { FeedbackMetadata, RiskProfileScopeType, Signal } from './types.ts';

export const DEFAULT_RISK_PROFILE_LABEL = 'Perfil predeterminado (aún no guardas uno)';

export function alertTone(status: string) {
  if (status === 'critical') {
    return {
      surface: 'border-status-critical/35 bg-status-critical/10',
      item: 'border-status-critical/25 bg-status-critical/10',
      icon: 'text-status-critical',
      badge: 'bg-status-critical/15 text-status-critical',
    };
  }
  if (status === 'warning') {
    return {
      surface: 'border-status-warning/35 bg-status-warning/10',
      item: 'border-status-warning/25 bg-status-warning/10',
      icon: 'text-status-warning',
      badge: 'bg-status-warning/15 text-status-warning',
    };
  }
  if (status === 'info') {
    return {
      surface: 'border-cobalt/20 bg-cobalt/10',
      item: 'border-cobalt/15 bg-cobalt/10',
      icon: 'text-cobalt',
      badge: 'bg-cobalt/15 text-cobalt',
    };
  }
  if (status === 'ok') {
    return {
      surface: 'border-status-good/30 bg-status-good/10',
      item: 'border-status-good/20 bg-status-good/10',
      icon: 'text-status-good',
      badge: 'bg-status-good/15 text-status-good',
    };
  }
  return {
    surface: 'border-hairline/70 bg-surface',
    item: 'border-hairline/70 bg-inset',
    icon: 'text-ink-secondary',
    badge: 'bg-surface-2 text-ink-secondary',
  };
}

export function statusLabel(status: string) {
  if (status === 'critical') return 'Critica';
  if (status === 'warning') return 'Revision';
  if (status === 'info') return 'Info';
  if (status === 'ok') return 'OK';
  return 'Falta información';
}

export function scopeLabel(scopeType: RiskProfileScopeType, scopeValue: string) {
  if (scopeType === 'ticker') return `Ticker ${scopeValue || 'sin activo'}`;
  if (scopeType === 'asset_class') return `Clase ${scopeValue || 'sin clase'}`;
  return 'Perfil global del usuario';
}

export function hasProbabilities(probabilities?: Record<string, number | null | undefined> | null): boolean {
  if (!probabilities) return false;
  return (['BUY', 'HOLD', 'SELL'] as const).some(
    (key) => typeof probabilities[key] === 'number' && Number.isFinite(probabilities[key]),
  );
}

export function recommendationLabel(key: string): string {
  const labels: Record<string, string> = {
    strong_buy: 'Compra fuerte',
    buy: 'Compra',
    hold: 'Mantener',
    sell: 'Venta',
    strong_sell: 'Venta fuerte',
    underperform: 'Bajo rendimiento',
    outperform: 'Sobre rendimiento',
  };
  return labels[key?.toLowerCase?.() ?? ''] ?? (key || 'Falta información');
}

export function recommendationTone(key: string): string {
  const normalized = key?.toLowerCase?.() ?? '';
  if (normalized === 'strong_buy' || normalized === 'buy' || normalized === 'outperform') {
    return 'bg-status-good/15 text-status-good';
  }
  if (normalized === 'strong_sell' || normalized === 'sell' || normalized === 'underperform') {
    return 'bg-status-critical/15 text-status-critical';
  }
  return 'bg-surface-2 text-ink-secondary';
}

export function signalTone(signal: Signal) {
  if (signal === 'BUY') {
    return {
      surface: 'border-status-good/30 bg-status-good/[0.08]',
      text: 'text-status-good',
      icon: 'text-status-good',
      iconBg: 'bg-status-good/15',
    };
  }
  if (signal === 'SELL') {
    return {
      surface: 'border-status-critical/30 bg-status-critical/[0.08]',
      text: 'text-status-critical',
      icon: 'text-status-critical',
      iconBg: 'bg-status-critical/15',
    };
  }
  return {
    surface: 'border-hairline/70 bg-surface',
    text: 'text-ink',
    icon: 'text-ink-secondary',
    iconBg: 'bg-surface-2',
  };
}

export function percentInputValue(value: number) {
  if (Number.isNaN(value)) return 0;
  return Math.round(value * 100);
}

export function formatNumber(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return value.toFixed(2);
}

export function formatBasisPoints(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return `${(value * 10_000).toFixed(1)} bps`;
}

export function formatCount(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return String(Math.round(value));
}

export function metricTone(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'text-ink-secondary';
  if (value > 0) return 'text-status-good';
  if (value < 0) return 'text-status-critical';
  return 'text-ink-secondary';
}

export function paperPositionTone(position?: string | null) {
  if (position === 'LONG') return 'bg-status-good/15 text-status-good';
  if (position === 'SHORT') return 'bg-status-critical/15 text-status-critical';
  return 'bg-surface-2 text-ink-secondary';
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCurrencyOrNA(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  return formatCurrency(value);
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('es-MX', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(value));
}

export function humanizeReason(reason: string) {
  const map: Record<string, string> = {
    confidence_below_trade_threshold: 'Confianza insuficiente',
    short_disabled: 'Ventas en corto desactivadas',
    expected_risk_above_limit: 'Riesgo esperado sobre el límite',
  };
  return map[reason] ?? reason.replaceAll('_', ' ');
}

export function feedbackLabel(feedback?: FeedbackMetadata) {
  if (!feedback || feedback.actual_label === undefined || feedback.actual_label === null) return 'Pendiente';
  if (feedback.is_correct === true) return `Acertó (${feedback.actual_label})`;
  if (feedback.is_correct === false) return `Falló (${feedback.actual_label})`;
  return feedback.actual_label;
}
