import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Panel } from '../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BUTTON, FIELD, LABEL } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { formatDateOnly } from '../finance/lib/format.ts';
import { putManualPrice, type Position } from './api.ts';

/** Without a market price, or already valued with a typed one. */
const needsTypedPrice = ({ market }: Position) =>
  market !== undefined && market.ticker === null && (market.status === 'no_price' || market.status === 'valued');

/** Price per unit of funds and debt, copied by the user from the statement. */
export function ManualPriceForm({ positions }: { positions: Position[] }) {
  const id = useId();
  const queryClient = useQueryClient();
  const symbols = [...new Set(positions.filter(needsTypedPrice).map((position) => position.symbol))];
  const [chosen, setChosen] = useState('');
  const [price, setPrice] = useState('');
  const [day, setDay] = useState(() => formatDateOnly());
  const [error, setError] = useState<string | null>(null);
  const symbol = symbols.includes(chosen) ? chosen : (symbols[0] ?? '');
  const save = useMutation({
    mutationFn: putManualPrice,
    onSuccess: async () => {
      setPrice('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.investments.all });
    },
  });
  if (symbols.length === 0) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d+(\.\d+)?$/.test(price.trim()) || !(Number(price) > 0)) return setError('Escribe el precio por título en pesos, por ejemplo 12.3456.');
    if (!day) return setError('Elige la fecha del precio.');
    setError(null);
    save.mutate({ symbol, price_date: day, price_mxn: price.trim() });
  };
  return (
    <Panel title="Precio de fondos y deuda" dense>
      <p className="text-sm text-ink-secondary">Estos instrumentos no tienen un precio público. Cópialo de tu estado de cuenta para saber cuánto valen.</p>
      <form onSubmit={submit} noValidate className="mt-3 grid items-end gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor={`${id}-symbol`} className={LABEL}>Instrumento</label>
          <select id={`${id}-symbol`} value={symbol} onChange={(e) => setChosen(e.target.value)} className={FIELD}>
            {symbols.map((name) => <option key={name}>{name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-price`} className={LABEL}>Precio por título (MXN)</label>
          <input id={`${id}-price`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`${id}-day`} className={LABEL}>Fecha del precio</label>
          <input id={`${id}-day`} type="date" value={day} max={formatDateOnly()} onChange={(e) => setDay(e.target.value)} className={FIELD} />
        </div>
        <button type="submit" className={BUTTON} disabled={save.isPending}>Guardar precio</button>
      </form>
      {error ?? save.error ? (
        <p role="alert" className="mt-2 text-sm text-status-critical">{error ?? apiErrorDetail(save.error, 'No se pudo guardar el precio.')}</p>
      ) : null}
      {save.isSuccess && !error ? <p role="status" className="mt-2 text-sm text-ink-secondary">Precio guardado.</p> : null}
    </Panel>
  );
}
