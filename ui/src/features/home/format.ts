import { parseMonthInput } from '../finance/lib/format.ts';

export type ChangeTone = 'good' | 'critical' | 'neutral';

export interface CountdownParts {
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
}

/** Capitalized full date in neutral Mexican Spanish, e.g. "Sábado, 28 de noviembre de 2026". */
export function formatSpanishFullDate(date: Date = new Date()): string {
  const raw = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return raw.length > 0 ? raw[0].toUpperCase() + raw.slice(1) : raw;
}

/** Compact relative time in Spanish, e.g. "hace 2 h", "en 15 min", or "Sin registro". */
export function formatRelativeTimeEs(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return 'Sin registro';
  const targetMs = Date.parse(iso);
  if (Number.isNaN(targetMs)) return 'Sin registro';

  const diffSeconds = Math.round((targetMs - nowMs) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  if (diffSeconds >= 0) {
    if (absSeconds < 60) return 'en menos de 1 min';
    if (absSeconds < 3600) return `en ${Math.round(absSeconds / 60)} min`;
    if (absSeconds < 86400) return `en ${Math.round(absSeconds / 3600)} h`;
    return `en ${Math.round(absSeconds / 86400)} d`;
  }

  if (absSeconds < 60) return 'hace instantes';
  if (absSeconds < 3600) return `hace ${Math.round(absSeconds / 60)} min`;
  if (absSeconds < 86400) return `hace ${Math.round(absSeconds / 3600)} h`;
  return `hace ${Math.round(absSeconds / 86400)} d`;
}

/** Splits remaining time until `targetIso` into non-negative hh/mm/ss parts. */
export function splitCountdown(targetIso: string | null | undefined, nowMs: number): CountdownParts {
  if (!targetIso) return { hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return { hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };

  const totalSeconds = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { hours, minutes, seconds, totalSeconds };
}

/** Display-only formatting for a decimal price string (e.g. crypto USD close). */
export function formatDecimalPrice(raw: string | null | undefined, currency: string = 'USD'): string {
  if (!raw) return 'Falta información';
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return raw;
  const maxDigits = Math.abs(numeric) >= 1 ? 2 : 4;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDigits,
  }).format(numeric);
}

/** Formats a backend Decimal percentage string without float arithmetic. */
export function formatSignedPctString(raw: string | null | undefined): { text: string; tone: ChangeTone } {
  if (!raw) return { text: 'Falta información', tone: 'neutral' };
  const trimmed = raw.trim();
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return { text: 'Falta información', tone: 'neutral' };
  if (/^[+-]?0+(?:\.0+)?$/.test(trimmed)) return { text: '0.00%', tone: 'neutral' };

  const isNegative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/^[+-]/, '');
  return {
    text: `${isNegative ? '-' : '+'}${unsigned}%`,
    tone: isNegative ? 'critical' : 'good',
  };
}

/** Formats a numeric market change_pct value with explicit sign and tone. */
export function formatSignedPctNumber(value: number): { text: string; tone: ChangeTone } {
  if (!Number.isFinite(value)) return { text: 'Falta información', tone: 'neutral' };
  if (value === 0) return { text: '0.00%', tone: 'neutral' };
  const tone: ChangeTone = value > 0 ? 'good' : 'critical';
  return {
    text: `${value > 0 ? '+' : ''}${value.toFixed(2)}%`,
    tone,
  };
}

/** Short month label for compact chart axes, e.g. "2026-11" -> "nov". */
export function formatShortMonthEs(month: string): string {
  const parsed = parseMonthInput(month);
  if (!parsed) return month;
  const date = new Date(parsed.year, parsed.month - 1, 1);
  return new Intl.DateTimeFormat('es-MX', { month: 'short' }).format(date).replace(/\.$/, '');
}

/** Display formatting for a market overview quote value based on its unit. */
export function formatMarketQuote(last: number, unit: 'points' | 'price' | 'percent', currency: string | null): string {
  if (!Number.isFinite(last)) return 'Falta información';
  if (unit === 'percent') return `${last.toFixed(2)}%`;
  if (unit === 'price' && currency) {
    try {
      return new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
      }).format(last);
    } catch {
      return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(last);
    }
  }
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(last);
}

/** Normalizes a headline for case- and whitespace-insensitive grouping. */
export function normalizeHeadline(headline: string): string {
  return headline.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Allows only http/https original article links; rejects `finnhub.io/api/...` endpoints. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if ((host === 'finnhub.io' || host.endsWith('.finnhub.io')) && (path === '/api' || path.startsWith('/api/'))) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function toneTextClass(tone: ChangeTone): string {
  if (tone === 'good') return 'text-status-good';
  if (tone === 'critical') return 'text-status-critical';
  return 'text-ink-muted';
}
