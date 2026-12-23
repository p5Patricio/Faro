import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconNotebook, IconTrash } from '@tabler/icons-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { MissingData } from '../../components/ui/MissingData.tsx';
import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../lib/apiError.ts';
import { cn } from '../../lib/cn.ts';
import { formatDay, percent } from '../../lib/formStyles.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { deleteDecision, getJournal, type Decision, type DecisionReview, type HorizonScore } from './api.ts';
import { ACTIONS, INDEX_NAMES, SIGNALS, horizon } from './copy.ts';
import { DecisionForm } from './DecisionForm.tsx';

function Score({ score, minimum }: { score: HorizonScore; minimum: number }) {
  const { decisions, user_hits: user, model_hits: model } = score.versus_model;
  return (
    <div className="rounded-lg border border-hairline/70 bg-surface p-4">
      <p className="text-xs text-ink-secondary">A {horizon(score.days)}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
        {score.hit_pct === null ? 'Sin resultados' : `${score.hit_pct}% de aciertos`}
      </p>
      {score.scored > 0 ? (
        <div className="mt-1 space-y-0.5 text-xs text-ink-muted">
          <p>Tu seguridad promedio era de {score.confidence_pct}%, con {score.scored} evaluadas.</p>
          {score.enough ? null : <p>Aún son pocas para sacar conclusiones: hacen falta {minimum}.</p>}
          {decisions > 0 ? <p>En las {decisions} donde el modelo opinó: tú {user}, modelo {model}.</p> : null}
        </div>
      ) : (
        <p className="mt-1 text-xs text-ink-muted">Se llena solo cuando se cumple el plazo.</p>
      )}
    </div>
  );
}

function Review({ review, index }: { review: DecisionReview; index: string }) {
  const scored = review.status === 'scored' && review.asset_pct !== null && review.index_pct !== null;
  return (
    <li className="text-xs text-ink-muted">
      <span className="font-medium text-ink-secondary">{horizon(review.days)}: </span>
      {scored ? (
        <>
          <span className={cn('font-medium', review.right ? 'text-status-good' : 'text-status-critical')}>
            {review.right ? 'Acierto' : 'Fallo'}
          </span>
          <span className="tabular-nums"> · {percent(review.asset_pct!)} contra {percent(review.index_pct!)} del {index}</span>
        </>
      ) : review.status === 'no_price' ? 'falta el precio de ese día' : `se evalúa el ${formatDay(review.due_on)}`}
    </li>
  );
}

function DecisionItem({ decision }: { decision: Decision }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteDecision(decision.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.journal.all }),
  });
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-ink">{ACTIONS[decision.action]} {decision.ticker}</h3>
          <p className="text-xs text-ink-muted">
            {formatDay(decision.decided_on)} · seguridad de {decision.confidence_pct}%
            {decision.model_signal ? ` · el modelo decía ${SIGNALS[decision.model_signal] ?? decision.model_signal}` : ''}
          </p>
        </div>
        {decision.can_delete ? (
          <button
            type="button" onClick={() => remove.mutate()} disabled={remove.isPending}
            aria-label={`Borrar la decisión sobre ${decision.ticker}`}
            className="rounded-md p-2 text-ink-muted transition hover:text-status-critical focus-ring touch-target"
          >
            <IconTrash size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <p className="whitespace-pre-line break-words text-sm text-ink-secondary">{decision.thesis}</p>
      <p className="whitespace-pre-line break-words text-sm text-ink-secondary">
        <span className="font-medium text-ink">Cambiaría de opinión si: </span>{decision.change_my_mind}
      </p>
      <ul className="flex flex-wrap gap-x-6 gap-y-1">
        {decision.reviews.map((review) => (
          <Review key={review.days} review={review} index={INDEX_NAMES[decision.benchmark] ?? decision.benchmark} />
        ))}
      </ul>
      {remove.error ? <p role="alert" className="text-sm text-status-critical">{apiErrorDetail(remove.error, 'No se pudo borrar.')}</p> : null}
    </li>
  );
}

/** The user's decisions, written before the outcome and scored against the index later. */
export function JournalPage() {
  const journal = useQuery({ queryKey: queryKeys.journal.all, queryFn: getJournal });
  if (journal.isPending) return <SkeletonLines />;
  if (journal.error) {
    return <MissingData reason={apiErrorDetail(journal.error, 'No se pudo leer el diario.')} onRetry={() => void journal.refetch()} />;
  }
  const { decisions, scoreboard, min_decisions: minimum, disclaimer } = journal.data;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-secondary">
        Escribe qué decides y por qué antes de conocer el resultado. Faro revisa cada decisión a los 30, 90 y 365 días.
      </p>
      <Panel title="Nueva decisión" icon={<IconNotebook size={16} aria-hidden="true" className="text-cobalt" />}>
        <DecisionForm />
      </Panel>
      {decisions.length > 0 ? (
        <section aria-label="Tus aciertos" className="grid gap-3 sm:grid-cols-3">
          {scoreboard.map((score) => <Score key={score.days} score={score} minimum={minimum} />)}
        </section>
      ) : null}
      <Panel title="Tus decisiones">
        {decisions.length > 0 ? (
          <ul className="divide-y divide-hairline/60">
            {decisions.map((decision) => <DecisionItem key={decision.id} decision={decision} />)}
          </ul>
        ) : (
          <EmptyState title="Todavía no hay decisiones" hint="También cuenta decidir no comprar: a veces es la mejor decisión." />
        )}
      </Panel>
      <p className="text-xs text-ink-muted">{disclaimer}</p>
    </div>
  );
}
