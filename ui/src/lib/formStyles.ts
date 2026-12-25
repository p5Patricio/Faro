import { BASE_CURRENCY, formatCents } from '../features/finance/lib/format.ts';

export const FIELD =
  'mt-1.5 h-11 w-full rounded-lg border border-hairline bg-canvas px-3 text-sm text-ink focus-ring focus:border-cobalt/50 disabled:opacity-50';
export const LABEL = 'block text-xs font-medium text-ink-muted';
export const HEAD = 'text-left text-xs text-ink-muted [&_th]:py-1 [&_th]:pr-4 [&_th]:font-medium';
export const BODY = 'divide-y divide-hairline/60 [&_td]:py-2 [&_td]:pr-4';

export const money = (cents: number) => formatCents(cents, BASE_CURRENCY);
export const percent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;

const dayFormat = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** Runs span years, so the year always shows. */
export const formatDay = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00Z`));
export const BUTTON =
  'inline-flex h-11 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-4 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 focus-ring disabled:opacity-50';
