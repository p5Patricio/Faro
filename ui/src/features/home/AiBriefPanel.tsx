import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { formatRelativeTimeEs } from './format.ts';
import { useHomeResource } from './hooks/useHomeResource.ts';
import type { AiDailyAnalysisResponse, AiNewsDigestResponse } from './types.ts';

const FALLBACK_DISCLAIMER = 'Contenido informativo generado por IA con datos públicos; no es asesoría de inversión.';

function Generated({ at, model }: { at: string | null; model: string | null }) {
  if (!at) return null;
  return <p className="text-[11px] text-ink-muted">Generado {formatRelativeTimeEs(at)}{model ? ` · ${model}` : ''}</p>;
}

/** Today's AI market briefing and news digest. Public market data only (no personal finances). */
export function AiBriefPanel() {
  const analysis = useHomeResource<AiDailyAnalysisResponse>('/ai/daily-analysis', 'No se pudo cargar el análisis del día.');
  const digest = useHomeResource<AiNewsDigestResponse>('/ai/news-digest', 'No se pudo cargar el resumen de noticias.');
  const a = analysis.data?.data_sufficient ? analysis.data.payload : null;
  const d = digest.data?.data_sufficient ? digest.data.payload : null;
  const loading = analysis.loading || digest.loading;

  return (
    <Panel title="Lo que dice la IA hoy">
      {loading && !a && !d ? (
        <SkeletonLines rows={4} />
      ) : !a && !d ? (
        <p className="text-sm text-ink-secondary">
          {analysis.error ?? analysis.data?.reason ?? digest.data?.reason ?? 'Aún no hay análisis generados.'}
        </p>
      ) : (
        <div className="space-y-4">
          {a ? (
            <section aria-label="Análisis del día" className="space-y-1.5">
              <h3 className="text-sm font-semibold text-ink">{a.headline_es}</h3>
              <p className="text-sm text-ink-secondary">{a.briefing_es}</p>
              {a.watch_list.length > 0 ? (
                <ul className="space-y-0.5 text-sm text-ink-secondary">
                  {a.watch_list.slice(0, 3).map((item) => (
                    <li key={item.ticker}><span className="font-mono text-ink">{item.ticker}</span>: {item.why_es}</li>
                  ))}
                </ul>
              ) : null}
              <Generated at={analysis.data?.generated_at ?? null} model={analysis.data?.model ?? null} />
            </section>
          ) : null}
          {d ? (
            <section aria-label="Resumen de noticias" className="space-y-1.5 border-t border-hairline/50 pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-ink-muted">Resumen de noticias</h3>
              <p className="text-sm text-ink-secondary">{d.summary_es}</p>
              {d.themes.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {d.themes.slice(0, 4).map((theme) => (
                    <li key={theme.title_es} className="rounded bg-cobalt/10 px-1.5 py-0.5 text-xs text-cobalt">{theme.title_es}</li>
                  ))}
                </ul>
              ) : null}
              <Generated at={digest.data?.generated_at ?? null} model={digest.data?.model ?? null} />
            </section>
          ) : null}
          <p className="text-[11px] text-ink-muted">{a?.disclaimer_es || FALLBACK_DISCLAIMER}</p>
        </div>
      )}
    </Panel>
  );
}
