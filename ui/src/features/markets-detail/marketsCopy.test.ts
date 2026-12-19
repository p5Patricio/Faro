import { describe, expect, it } from 'vitest';
import { actionLabel, formatCostPercent, formatPercent, paperTradingNote, positionLabel } from './marketsCopy.ts';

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
});
