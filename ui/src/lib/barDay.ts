// A daily bar is stored at midnight UTC of its trading day and the API sends it
// in Mexico's offset ("2026-12-30T18:00:00-06:00" is the bar of December 31).
// Its day must be read in UTC: local time shows the day before.

/** Trading day of a daily bar as `YYYY-MM-DD`, or `null` when it is not a date. */
export function barDay(timestamp: string): string | null {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

const SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WITH_YEAR = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Trading day of a daily bar for the reader, e.g. "31 dic". */
export function formatBarDay(timestamp: string, { year = false }: { year?: boolean } = {}): string {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? (year ? WITH_YEAR : SHORT).format(date) : timestamp;
}
