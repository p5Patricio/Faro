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

export const DEFAULT_MODEL_LABEL = 'Modelo propio';
export const DEFAULT_FEATURE_SET_LABEL = 'Conjunto de indicadores propio';
export const DEFAULT_LABEL_METHOD_LABEL = 'Método de etiquetado propio';

const MODEL_NAME_LABELS: Record<string, string> = {
  extra_trees: 'Modelo de árboles (Extra Trees)',
  random_forest: 'Bosque aleatorio (Random Forest)',
  baseline_hist_gradient_boosting: 'Árboles reforzados (Gradient Boosting)',
  hist_gradient_boosting: 'Árboles reforzados (Gradient Boosting)',
  logistic_regression: 'Regresión logística',
};

const FEATURE_SET_LABELS: Record<string, string> = {
  technical_v1: 'Indicadores técnicos v1',
  technical_v2: 'Indicadores técnicos v2',
  fundamental_v1: 'Indicadores técnicos y fundamentales',
  technical_alpha_v1: 'Indicadores técnicos ampliados',
  sentiment_v1: 'Indicadores técnicos y sentimiento de noticias',
};

const LABEL_METHOD_LABELS: Record<string, string> = {
  triple_barrier: 'Etiquetado por barreras de precio',
  fixed_horizon: 'Etiquetado por horizonte fijo',
};

const BLOCKED_REASON_LABELS: Record<string, string> = {
  confidence_below_trade_threshold: 'Confianza insuficiente',
  short_disabled: 'Ventas en corto desactivadas',
  expected_risk_above_limit: 'Riesgo esperado sobre el límite',
};

export function modelLabel(name?: string | null): string {
  const trimmed = name?.trim();
  if (!trimmed) return DEFAULT_MODEL_LABEL;
  const key = trimmed.split(':')[0].trim().toLowerCase();
  return MODEL_NAME_LABELS[key] ?? DEFAULT_MODEL_LABEL;
}

export function featureSetLabel(featureSet?: string | null): string {
  const key = featureSet?.trim().toLowerCase();
  if (!key) return DEFAULT_FEATURE_SET_LABEL;
  return FEATURE_SET_LABELS[key] ?? DEFAULT_FEATURE_SET_LABEL;
}

export function labelMethodLabel(method?: string | null): string {
  const key = method?.trim().toLowerCase();
  if (!key) return DEFAULT_LABEL_METHOD_LABEL;
  return LABEL_METHOD_LABELS[key] ?? DEFAULT_LABEL_METHOD_LABEL;
}

export function humanizeBlockedReason(reason: string): string {
  const trimmed = reason.trim();
  return BLOCKED_REASON_LABELS[trimmed] ?? trimmed.replaceAll('_', ' ');
}

export function formatReasonChip(reason: string): string {
  const trimmed = reason.trim();
  const modelMatch = /^Modelo\s+([^:\s]+)(?::\S+)?$/i.exec(trimmed);
  if (modelMatch) return modelLabel(modelMatch[1]);
  const featureMatch = /^Feature\s+set\s+(\S+)$/i.exec(trimmed);
  if (featureMatch) return featureSetLabel(featureMatch[1]);
  const labelMatch = /^Label(?:\s+method)?\s+(\S+)$/i.exec(trimmed);
  if (labelMatch) return labelMethodLabel(labelMatch[1]);
  const blockedMatch = /^Bloqueada por riesgo:\s*(.+)$/i.exec(trimmed);
  if (blockedMatch) {
    const translated = blockedMatch[1]
      .split(',')
      .map((item) => humanizeBlockedReason(item))
      .filter(Boolean)
      .join(', ');
    return `Ajustada por riesgo: ${translated}`;
  }
  return trimmed;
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
  lastClose: {
    label: 'Último cierre',
    hint: 'Último precio registrado al cierre de la jornada más reciente.',
  },
  positionSize: {
    label: 'Tamaño máximo',
    hint: 'Qué parte de tu capital permitiría usar este perfil en una sola operación.',
  },
  stopLoss: {
    label: 'Límite de pérdida',
    hint: 'Porcentaje máximo de caída desde la entrada antes de cerrar la operación simulada.',
  },
  takeProfit: {
    label: 'Meta de ganancia',
    hint: 'Porcentaje de subida esperado para considerar cerrar la operación simulada.',
  },
  riskProfile: {
    label: 'Perfil activo',
    hint: 'Conjunto de límites de riesgo aplicado al evaluar la señal de este activo.',
  },
  baseSignal: {
    label: 'Señal original',
    hint: 'Lo que arrojó el modelo antes de aplicar tus límites de riesgo.',
  },
  expectedRisk: {
    label: 'Riesgo esperado',
    hint: 'Estimación de qué tanto podría variar el precio en el horizonte analizado.',
  },
  minConfidence: {
    label: 'Confianza mínima',
    hint: 'Nivel mínimo de seguridad que debe tener el modelo para mostrar una señal de compra o venta.',
  },
  maxRisk: {
    label: 'Riesgo máximo permitido',
    hint: 'Límite superior de variación esperada para no bloquear la señal.',
  },
  allowShort: {
    label: 'Permitir ventas en corto',
    hint: 'Permite evaluar señales de ganancia si el precio baja; si lo desactivas, solo se consideran compras.',
  },
  accuracy: {
    label: 'Acierto',
    hint: 'Porcentaje de predicciones pasadas cuya dirección coincidió con lo que pasó en el mercado.',
  },
  meanConfidence: {
    label: 'Confianza promedio',
    hint: 'Qué tan seguro estuvo el modelo, en promedio, al emitir esas señales.',
  },
  meanReturn: {
    label: 'Rendimiento medio',
    hint: 'Resultado promedio observado por cada predicción evaluada.',
  },
  totalReturn: {
    label: 'Rendimiento acumulado',
    hint: 'Suma de los resultados observados en todas las predicciones evaluadas.',
  },
  signalAccuracy: {
    label: 'Acierto de las señales',
    hint: 'De las veces que el modelo dijo comprar o vender, en qué porcentaje acertó. No cuenta las veces que prefirió esperar.',
  },
  confidenceGap: {
    label: 'Exceso de confianza',
    hint: 'Confianza promedio menos acierto real. Si es positivo, el modelo se cree más seguro de lo que es.',
  },
  signalReturn: {
    label: 'Resultado por señal',
    hint: 'Ganancia o pérdida promedio de seguir cada señal, antes de comisiones. En una venta gana si el precio baja.',
  },
  abstentions: {
    label: 'Veces que esperó',
    hint: 'Predicciones sin confianza suficiente para comprar o vender. No cuentan como error.',
  },
  modelType: {
    label: 'Tipo de modelo',
    hint: 'Algoritmo estadístico que analiza el historial para generar la señal informativa.',
  },
  modelAge: {
    label: 'Entrenamiento',
    hint: 'Cuándo se entrenó el modelo activo; si supera 30 días se marca como desactualizado.',
  },
  dataUsed: {
    label: 'Datos analizados',
    hint: 'Grupo de indicadores de precio, fundamentales o noticias que usa el modelo.',
  },
  targetMethod: {
    label: 'Cómo se evalúa el objetivo',
    hint: 'Regla usada durante el entrenamiento para definir si un movimiento fue de subida, bajada o lateral.',
  },
  lastEvaluation: {
    label: 'Última comprobación',
    hint: 'Si la señal ya cumplió su plazo y si coincidió con el movimiento real del precio.',
  },
  analystCount: {
    label: 'Analistas',
    hint: 'Cantidad de analistas externos incluidos en el consenso público.',
  },
  analystTargetMean: {
    label: 'Precio objetivo promedio',
    hint: 'Promedio de los precios objetivo publicados por analistas externos; es solo referencia.',
  },
  analystTargetRange: {
    label: 'Rango estimado',
    hint: 'Diferencia entre el precio objetivo más bajo y el más alto reportado por analistas.',
  },
  profitFactor: {
    label: 'Factor de ganancia',
    hint: 'Ganancia bruta dividida entre pérdida bruta. Arriba de 1 indica más ganancias que pérdidas.',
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
