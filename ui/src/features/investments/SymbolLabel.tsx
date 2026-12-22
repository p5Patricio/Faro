import { InfoLabel } from '../../components/ui/Tooltip.tsx';

const REPORTO_HINT =
  'Reporto: operación de muy corto plazo respaldada por valores (como Smart Cash) que genera intereses diarios.';

export function SymbolLabel({ symbol }: { symbol: string }) {
  if (/reporto/i.test(symbol)) {
    return <InfoLabel label={symbol} hint={REPORTO_HINT} />;
  }
  return <>{symbol}</>;
}
