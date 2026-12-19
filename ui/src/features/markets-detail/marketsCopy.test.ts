import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FEATURE_SET_LABEL,
  DEFAULT_LABEL_METHOD_LABEL,
  DEFAULT_MODEL_LABEL,
  actionLabel,
  featureSetLabel,
  formatCostPercent,
  formatPercent,
  formatReasonChip,
  labelMethodLabel,
  modelLabel,
  paperTradingNote,
  positionLabel,
} from './marketsCopy.ts';

describe('marketsCopy', () => {
  it('says in plain words why a simulation has no trades, and stays silent when it traded', () => {
    expect(paperTradingNote({ signal_count: 0, active_signal_count: 0 })).toBe(
      'Aún no hay señales del modelo para este activo, así que no hay nada que simular.',
    );
    expect(paperTradingNote({ signal_count: 44, active_signal_count: 0 })).toBe(
      'El modelo solo recomendó mantener en las 44 señales: la cuenta no compró ni vendió y sigue igual.',
    );
    expect(paperTradingNote({ signal_count: 1, active_signal_count: 0 })).toContain('su única señal');
    expect(paperTradingNote({ signal_count: 57, active_signal_count: 3 })).toBeNull();
  });

  it('translates positions, actions and costs, and keeps an unknown value readable', () => {
    expect([positionLabel('FLAT'), positionLabel('LONG'), positionLabel('SHORT'), positionLabel(null)]).toEqual([
      'Sin posición',
      'Comprado',
      'Vendido en corto',
      'Sin posición',
    ]);
    expect([actionLabel('BUY'), actionLabel('HOLD'), actionLabel('SELL'), actionLabel('OTRO')]).toEqual([
      'Comprar',
      'Mantener',
      'Vender',
      'OTRO',
    ]);
    expect(formatCostPercent(10)).toBe('0.10%');
  });

  it('shows small percentages honestly: 0.06% is not "0%", and a tiny negative is not "-0%"', () => {
    expect([0.5531, 0.000553, -0.0004, 0, 0.00001, -0.00001].map(formatPercent)).toEqual([
      '55%',
      '0.06%',
      '-0.04%',
      '0%',
      '0%',
      '0%',
    ]);
    expect(formatPercent(null)).toBe('Falta información');
  });

  it('maps known model, feature set, label method, and raw backend chips with safe fallbacks', () => {
    expect(modelLabel('extra_trees')).toBe('Modelo de árboles (Extra Trees)');
    expect(modelLabel('extra_trees:auto_20261026')).toBe('Modelo de árboles (Extra Trees)');
    expect(modelLabel('baseline_hist_gradient_boosting')).toBe('Árboles reforzados (Gradient Boosting)');
    expect(modelLabel('custom_unknown_model')).toBe(DEFAULT_MODEL_LABEL);
    expect(modelLabel(null)).toBe(DEFAULT_MODEL_LABEL);

    expect(featureSetLabel('technical_v2')).toBe('Indicadores técnicos v2');
    expect(featureSetLabel('fundamental_v1')).toBe('Indicadores técnicos y fundamentales');
    expect(featureSetLabel('unknown_features')).toBe(DEFAULT_FEATURE_SET_LABEL);

    expect(labelMethodLabel('triple_barrier')).toBe('Etiquetado por barreras de precio');
    expect(labelMethodLabel('fixed_horizon')).toBe('Etiquetado por horizonte fijo');
    expect(labelMethodLabel('custom_label')).toBe(DEFAULT_LABEL_METHOD_LABEL);

    expect(formatReasonChip('Modelo extra_trees:auto_20261026')).toBe('Modelo de árboles (Extra Trees)');
    expect(formatReasonChip('Feature set technical_v2')).toBe('Indicadores técnicos v2');
    expect(formatReasonChip('Label triple_barrier')).toBe('Etiquetado por barreras de precio');
    expect(formatReasonChip('Bloqueada por riesgo: short_disabled, confidence_below_trade_threshold')).toBe(
      'Ajustada por riesgo: Ventas en corto desactivadas, Confianza insuficiente',
    );
    expect(formatReasonChip('Texto ya legible')).toBe('Texto ya legible');
  });
});
