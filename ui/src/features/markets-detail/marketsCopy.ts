// Plain-language Spanish for the jargon on the Mercados page, in one place so the Paper
// trading tab, the Backtests tab and the decision card use the same words.

const POSITION_LABELS: Record<string, string> = {
  LONG: 'Comprado',
  SHORT: 'Vendido en corto',
  FLAT: 'Sin posición',
};

export { actionLabel } from '../../lib/actionLabel.ts';

export function positionLabel(state?: string | null): string {
  const key = state ?? 'FLAT';
  return POSITION_LABELS[key] ?? key;
}

/** Each metric has one name and one short explanation, whichever tab shows it. */
export const METRIC_COPY = {
  accountValue: { label: 'Valor de la cuenta', hint: 'Cuánto valdría la cuenta simulada ahora, ya con comisiones.' },
  result: { label: 'Resultado', hint: 'Cuánto ganó o perdió, en porcentaje, desde que empezó la simulación.' },
  worstDrop: {
    label: 'Peor caída',
    hint: 'La mayor baja desde el punto más alto. Muestra cuánto habría dolido en el peor momento.',
  },
  operations: { label: 'Operaciones', hint: 'Cuántas veces compró o vendió.' },
  invested: { label: 'Capital invertido', hint: 'Qué parte de la cuenta estuvo invertida, en promedio.' },
  costPerOperation: {
    label: 'Costo por operación',
    hint: 'Comisión más deslizamiento: la diferencia entre el precio esperado y el que realmente se obtiene.',
  },
} as const;

/** A ratio as a percentage; a small real value (0.06%) must not read as "0%", nor a tiny negative as "-0%". */
export function formatPercent(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return 'Falta información';
  const pct = Math.abs(value * 100) < 0.005 ? 0 : value * 100;
  return `${pct.toFixed(Math.abs(pct) > 0 && Math.abs(pct) < 0.5 ? 2 : 0)}%`;
}

/** Basis points as a plain percentage: 10 bps is 0.10%. */
export function formatCostPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

/** Why a simulation has nothing to show (instead of a silent flat line); null when it traded. */
export function paperTradingNote(
  metrics?: { signal_count?: number | null; active_signal_count?: number | null } | null,
): string | null {
  const signals = metrics?.signal_count ?? 0;
  if (signals === 0) return 'Aún no hay señales del modelo para este activo, así que no hay nada que simular.';
  if ((metrics?.active_signal_count ?? 0) === 0) {
    const which = signals === 1 ? 'su única señal' : `las ${signals} señales`;
    return `El modelo solo recomendó mantener en ${which}: la cuenta no compró ni vendió y sigue igual.`;
  }
  return null;
}
