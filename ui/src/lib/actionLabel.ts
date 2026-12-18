const ACTION_LABELS: Record<string, string> = { BUY: 'Comprar', HOLD: 'Mantener', SELL: 'Vender' };

/** The model's BUY / HOLD / SELL in plain Spanish; an unknown value is returned as it came. */
export function actionLabel(action?: string | null): string {
  const key = action ?? 'HOLD';
  return ACTION_LABELS[key] ?? key;
}
