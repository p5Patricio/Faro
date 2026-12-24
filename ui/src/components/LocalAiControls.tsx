import { apiErrorDetail } from '../lib/apiError.ts';
import { BUTTON } from '../lib/formStyles.ts';
import type { LocalAiJob, useLocalAiTask } from '../lib/localAiTask.ts';

function outcome(job: LocalAiJob): string {
  const result = {
    running: '',
    done: 'La IA terminó.',
    canceled: 'Detuviste la clasificación.',
    failed: job.error ?? 'La IA local falló.',
  }[job.status];
  const memory = job.released ? 'La memoria ya quedó libre.' : 'No se pudo confirmar que la memoria quedó libre: revisa Ollama.';
  return job.released === null ? result : `${result} ${memory}`;
}

interface Props {
  task: Pick<ReturnType<typeof useLocalAiTask>, 'state' | 'start' | 'cancel'>;
  label: string;
  againLabel: string;
  onStart?: () => void;
}

/** Start and stop buttons of a local AI task, its progress, and why it cannot start. */
export function LocalAiControls({ task: { state, start, cancel }, label, againLabel, onStart }: Props) {
  if (!state) return null;
  const { job, local_ai: localAi } = state;
  if (job?.status === 'running') {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="status">
          {job.done === 0 ? 'Cargando el modelo. Puede tardar un minuto.' : `Clasificados ${job.done} de ${job.total}.`}
        </p>
        <button type="button" className={BUTTON} disabled={cancel.isPending || cancel.isSuccess} onClick={() => cancel.mutate()}>
          {cancel.isSuccess ? 'Deteniendo…' : 'Detener'}
        </button>
      </div>
    );
  }
  return (
    <>
      {job ? <p role="status">{outcome(job)}</p> : null}
      <button
        type="button"
        className={BUTTON}
        disabled={!localAi?.ready || state.pending === 0 || start.isPending}
        onClick={() => {
          cancel.reset();
          onStart?.();
          start.mutate();
        }}
      >
        {job ? againLabel : label}
      </button>
      {localAi && !localAi.ready ? <ul className="space-y-1">{localAi.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul> : null}
      {start.error ? (
        <p role="alert" className="text-status-critical">{apiErrorDetail(start.error, 'No se pudo iniciar la IA local. Inténtalo de nuevo.')}</p>
      ) : null}
    </>
  );
}
