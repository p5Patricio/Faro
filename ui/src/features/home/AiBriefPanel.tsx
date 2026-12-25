import { Panel } from '../../components/ui/Panel.tsx';
import { SkeletonLines } from '../../components/ui/Skeleton.tsx';
import { formatRelativeTimeEs } from './format.ts';
import { useHomeResource } from './hooks/useHomeResource.ts';
import type { AiDailyAnalysisResponse, AiNewsDigestResponse, AiScoreSide, AiScorecardResponse } from './types.ts';

const FALLBACK_DISCLAIMER = 'Contenido informativo generado por IA con datos públicos; no es asesoría de inversión.';

function Generated({ at, model }: { at: string | null; model: string | null }) {
  if (!at) return null;
  return <p className="text-[11px] text-ink-muted">Generado {formatRelativeTimeEs(at)}{model ? ` · ${model}` : ''}</p>;
}

const SENTIMENT: Record<string, { label: string; className: string }> = {
  positive: { label: 'Positivo', className: 'text-status-good' },
  negative: { label: 'Negativo', className: 'text-status-critical' },
  neutral: { label: 'Neutral', className: 'text-ink-muted' },
  mixed: { label: 'Mixto', className: 'text-ink-secondary' },
};

function SentimentLabel({ value }: { value: string }) {
  const known = SENTIMENT[value];
  return known ? <span className={`text-xs font-medium ${known.className}`}>{known.label}</span> : null;
}

interface SectorItem {
  sector: string;
  sentiment: string;
  note: string;
  headline?: string;
}

function SectorList({ title, items }: { title: string; items: SectorItem[] }) {
  if (items.length === 0) return null;
  return (
    <details className="text-sm text-ink-secondary">
      <summary className="focus-ring cursor-pointer font-medium text-ink">{title} ({items.length})</summary>
      <ul className="mt-1.5 space-y-2">
        {items.map((item) => (
          <li key={`${item.sector}-${item.note}`}>
            <span className="font-medium text-ink">{item.sector}</span> <SentimentLabel value={item.sentiment} />
            <p>{item.note}</p>
            {item.headline ? <p className="text-[11px] text-ink-muted">Titular: {item.headline}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function sideText(label: string, side: AiScoreSide): string {
  if (side.evaluated === 0) return '';
  const excess = side.avg_excess_pct === null ? '' : `, ${side.avg_excess_pct >= 0 ? '+' : ''}${side.avg_excess_pct.toFixed(1)} % vs S&P 500`;
  return `${label}: ${side.hits} de ${side.evaluated} acertadas${excess}`;
}

/** How past daily analyses did, once their horizon passed. */
function Scorecard({ score }: { score: AiScorecardResponse }) {
  if (score.analyses === 0) return null;
  const parts = [sideText('Prometedoras', score.promising), sideText('Para descartar', score.discard)].filter(Boolean);
  const summary = parts.length > 0
    ? parts.join(' · ')
    : `Todavía no hay resultados: cada análisis se califica ${score.horizon_days} días hábiles después.`;
  const pending = parts.length > 0 && score.pending > 0 ? ` (${score.pending} por calificar)` : '';
  return (
    <section aria-label="¿Le atina la IA?" className="space-y-1 border-t border-hairline/50 pt-3">
      <h3 className="text-xs font-medium uppercase tracking-wide text-ink-muted">¿Le atina la IA?</h3>
      <p className="text-sm text-ink-secondary">{summary}{pending}</p>
      <p className="text-[11px] text-ink-muted">{score.note}</p>
    </section>
  );
}

/** Today's AI market briefing and news digest. Public market data only (no personal finances). */
export function AiBriefPanel() {
  const analysis = useHomeResource<AiDailyAnalysisResponse>('/ai/daily-analysis', 'No se pudo cargar el análisis del día.');
  const digest = useHomeResource<AiNewsDigestResponse>('/ai/news-digest', 'No se pudo cargar el resumen de noticias.');
  const score = useHomeResource<AiScorecardResponse>('/ai/scorecard', 'No se pudo cargar el marcador de la IA.');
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
              <SectorList
                title="Lectura por sector"
                items={(a.sectors ?? []).map((s) => ({ sector: s.sector_es, sentiment: s.sentiment, note: s.view_es }))}
              />
              <Generated at={analysis.data?.generated_at ?? null} model={analysis.data?.model ?? null} />
            </section>
          ) : null}
          {d ? (
            <section aria-label="Resumen de noticias" className="space-y-1.5 border-t border-hairline/50 pt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-ink-muted">Resumen de noticias</h3>
              {d.overall_sentiment ? (
                <p className="text-sm text-ink-secondary">Tono general: <SentimentLabel value={d.overall_sentiment} /></p>
              ) : null}
              <p className="text-sm text-ink-secondary">{d.summary_es}</p>
              {d.themes.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {d.themes.slice(0, 4).map((theme) => (
                    <li key={theme.title_es} className="rounded bg-cobalt/10 px-1.5 py-0.5 text-xs text-cobalt">{theme.title_es}</li>
                  ))}
                </ul>
              ) : null}
              <SectorList
                title="Qué puede afectar a cada sector"
                items={(d.sectors ?? []).map((s) => ({ sector: s.sector_es, sentiment: s.sentiment, note: s.note_es, headline: s.headline }))}
              />
              <Generated at={digest.data?.generated_at ?? null} model={digest.data?.model ?? null} />
            </section>
          ) : null}
          {score.data ? <Scorecard score={score.data} /> : null}
          <p className="text-[11px] text-ink-muted">{a?.disclaimer_es || FALLBACK_DISCLAIMER}</p>
        </div>
      )}
    </Panel>
  );
}
