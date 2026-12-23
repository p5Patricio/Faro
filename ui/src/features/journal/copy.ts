import type { DecisionAction } from './api.ts';

export const ACTIONS: Record<DecisionAction, string> = {
  buy: 'Comprar',
  sell: 'Vender',
  hold: 'Mantener',
  avoid: 'No comprar',
};
export const SIGNALS: Record<string, string> = { BUY: 'comprar', SELL: 'vender', HOLD: 'mantener' };
export const INDEX_NAMES: Record<string, string> = { '^GSPC': 'S&P 500', '^MXX': 'IPC' };
export const horizon = (days: number) => (days === 365 ? '1 año' : `${days} días`);
