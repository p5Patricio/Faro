import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { BUTTON, FIELD, LABEL } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { addDecision, type DecisionAction } from './api.ts';
import { ACTIONS } from './copy.ts';

const AREA = `${FIELD} h-auto min-h-20 py-2`;

export function DecisionForm() {
  const id = useId();
  const queryClient = useQueryClient();
  const [ticker, setTicker] = useState('');
  const [action, setAction] = useState<DecisionAction>('buy');
  const [thesis, setThesis] = useState('');
  const [exit, setExit] = useState('');
  const [confidence, setConfidence] = useState(70);
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: addDecision });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ticker.trim() || !thesis.trim() || !exit.trim()) {
      return setError('Escribe la clave, tu razón y qué te haría cambiar de opinión.');
    }
    try {
      await mutation.mutateAsync({ ticker, action, thesis, change_my_mind: exit, confidence_pct: confidence });
      await queryClient.invalidateQueries({ queryKey: queryKeys.journal.all });
      setTicker('');
      setThesis('');
      setExit('');
      setError(null);
    } catch (caught) {
      setError(apiErrorDetail(caught, 'No se pudo guardar la decisión.'));
    }
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}-ticker`} className={LABEL}>Clave (ej. SPY, FUNO11.MX)</label>
        <input id={`${id}-ticker`} value={ticker} maxLength={32} onChange={(e) => setTicker(e.target.value)} className={FIELD} />
      </div>
      <div>
        <label htmlFor={`${id}-action`} className={LABEL}>Decisión</label>
        <select id={`${id}-action`} value={action} onChange={(e) => setAction(e.target.value as DecisionAction)} className={FIELD}>
          {Object.entries(ACTIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-thesis`} className={LABEL}>¿Por qué?</label>
        <textarea id={`${id}-thesis`} value={thesis} maxLength={2000} onChange={(e) => setThesis(e.target.value)} className={AREA} />
      </div>
      <div>
        <label htmlFor={`${id}-exit`} className={LABEL}>¿Qué te haría cambiar de opinión?</label>
        <textarea id={`${id}-exit`} value={exit} maxLength={1000} onChange={(e) => setExit(e.target.value)} className={AREA} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-confidence`} className={LABEL}>
          Qué tan seguro estás de ganarle al índice: <span className="tabular-nums text-ink">{confidence}%</span>
        </label>
        <input
          id={`${id}-confidence`} type="range" min={50} max={100} step={5} value={confidence}
          onChange={(e) => setConfidence(Number(e.target.value))} className="mt-2 h-6 w-full accent-cobalt focus-ring"
        />
        <p className="text-xs text-ink-muted">50% es como lanzar una moneda.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" className={BUTTON} disabled={mutation.isPending}>Guardar decisión</button>
        <p className="text-xs text-ink-muted">Se guarda con la fecha de hoy y no se puede editar. Solo puedes borrarla hoy.</p>
      </div>
      {error ? <p role="alert" className="text-sm text-status-critical sm:col-span-2">{error}</p> : null}
    </form>
  );
}
