import { useState } from 'react';
import { IconCpu } from '@tabler/icons-react';
import { Panel } from '../../../components/ui/Panel.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { BUTTON } from '../../../lib/formStyles.ts';
import { usePutCategoryRuleMutation } from '../hooks/useFinanceApi.ts';
import { useCategorySuggestions, type CategorySuggestion, type SuggestionJob } from '../lib/localAi.ts';
import type { FinanceCategory } from '../types.ts';

const keyOf = (item: CategorySuggestion) => `${item.kind}:${item.merchant}`;

function outcome(job: SuggestionJob): string {
  const result = {
    running: '',
    done: 'La IA terminó.',
    canceled: 'Detuviste la clasificación.',
    failed: job.error ?? 'La IA local falló.',
  }[job.status];
  const memory = job.released ? 'La memoria ya quedó libre.' : 'No se pudo confirmar que la memoria quedó libre: revisa Ollama.';
  return job.released === null ? result : `${result} ${memory}`;
}

interface RowProps {
  item: CategorySuggestion;
  categories: FinanceCategory[];
  saving: boolean;
  onConfirm: (categoryId: string) => void;
  onDismiss: () => void;
}

function SuggestionRow({ item, categories, saving, onConfirm, onDismiss }: RowProps) {
  const [categoryId, setCategoryId] = useState(item.category_id ?? '');
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <span className="min-w-40 flex-1 text-sm text-ink">
        {item.merchant}
        <span className="text-ink-muted"> · {item.count === 1 ? '1 movimiento' : `${item.count} movimientos`}</span>
      </span>
      <select
        aria-label={`Categoría sugerida para ${item.merchant}`}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
        className="focus-ring h-11 rounded-lg border border-hairline bg-canvas px-2 text-sm text-ink"
      >
        <option value="">Sin sugerencia: elige una</option>
        {categories.filter((c) => c.kind === item.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <button type="button" className={BUTTON} disabled={!categoryId || saving} onClick={() => onConfirm(categoryId)} aria-label={`Confirmar ${item.merchant}`}>
        Confirmar
      </button>
      <button type="button" onClick={onDismiss} aria-label={`Descartar ${item.merchant}`} className="focus-ring h-11 rounded-lg px-2 text-sm text-ink-secondary hover:text-ink">
        Descartar
      </button>
    </li>
  );
}

/**
 * Suggests categories with an AI that runs on this computer. It starts only
 * with the button and saves nothing until the user confirms each merchant.
 */
export function LocalAiPanel({ month, categories }: { month: string; categories: FinanceCategory[] }) {
  const { state, start, cancel } = useCategorySuggestions(month);
  const rule = usePutCategoryRuleMutation();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  if (!state) return null;

  const { job, local_ai: localAi } = state;
  const running = job?.status === 'running';
  const suggestions = (job?.suggestions ?? []).filter((item) => !dismissed.has(keyOf(item)));
  if (state.pending === 0 && !running) return null;
  const error = rule.error ?? start.error;

  return (
    <Panel title="Clasificar con IA local" icon={<IconCpu aria-hidden="true" size={16} stroke={1.75} className="text-cobalt" />}>
      <div className="space-y-3 text-sm text-ink-secondary">
        <p>
          {state.pending === 1 ? 'Hay 1 comercio' : `Hay ${state.pending} comercios`} sin categoría este mes. La IA corre en tu
          computadora: tus datos no salen de aquí.
        </p>

        {running ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="status">
              {job.done === 0 ? 'Cargando el modelo. Puede tardar un minuto.' : `Clasificados ${job.done} de ${job.total}.`}
            </p>
            <button type="button" className={BUTTON} disabled={cancel.isPending || cancel.isSuccess} onClick={() => cancel.mutate()}>
              {cancel.isSuccess ? 'Deteniendo…' : 'Detener'}
            </button>
          </div>
        ) : (
          <>
            {job ? <p role="status">{outcome(job)}</p> : null}
            <button
              type="button"
              className={BUTTON}
              disabled={!localAi?.ready || start.isPending}
              onClick={() => {
                cancel.reset();
                setDismissed(new Set());
                start.mutate();
              }}
            >
              {job ? 'Volver a clasificar' : 'Clasificar con IA local'}
            </button>
            {localAi && !localAi.ready ? (
              <ul className="space-y-1">{localAi.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            ) : null}
          </>
        )}

        {suggestions.length > 0 ? (
          <>
            <p>Al confirmar, Faro ordena los movimientos de ese comercio y recuerda la categoría para los siguientes.</p>
            <ul aria-label="Sugerencias de la IA" className="divide-y divide-hairline/60">
              {suggestions.map((item) => (
                <SuggestionRow
                  key={keyOf(item)}
                  item={item}
                  categories={categories}
                  saving={rule.isPending}
                  onConfirm={(categoryId) => rule.mutate({ pattern: item.merchant, category_id: categoryId, kind: item.kind })}
                  onDismiss={() => setDismissed((current) => new Set(current).add(keyOf(item)))}
                />
              ))}
            </ul>
          </>
        ) : null}

        {error ? <p role="alert" className="text-status-critical">{apiErrorDetail(error, 'No se pudo completar la acción. Inténtalo de nuevo.')}</p> : null}
      </div>
    </Panel>
  );
}
