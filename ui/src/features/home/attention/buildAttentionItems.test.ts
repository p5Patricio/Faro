import { describe, expect, it } from 'vitest';
import { buildAttentionItems, type AttentionInputs, type SourceResult } from './buildAttentionItems.ts';

const NOW = new Date('2026-12-18T12:00:00-06:00');
const ok = <T>(data: T): SourceResult<T> => ({ data, error: null });
const empty = { data: null, error: null };
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

function inputs(over: Partial<AttentionInputs> = {}): AttentionInputs {
  return {
    jobs: empty,
    crypto: empty,
    news: empty,
    signals: empty,
    telegram: empty,
    ai: ok({ configured: true }),
    retentions: empty,
    ...over,
  } as AttentionInputs;
}
const telegram = (over: object = {}) => ok({ configured: true, recent_notifications: [], ...over } as never);
const retentions = (year: number, documents: unknown[]) =>
  ok({ year, documents, reconciliation: [{ status: 'sin_constancia' }] } as never);

describe('buildAttentionItems', () => {
  it('flags a recent job failure as a warning', () => {
    const t = telegram({ recent_notifications: [{ created_at: hoursAgo(2), kind: 'job_failure', title: 'Ciclo diario', status: 'sent' }] });
    const { items } = buildAttentionItems(inputs({ telegram: t }), NOW);
    expect(items).toMatchObject([{ severity: 'warning', title: 'Una tarea programada falló' }]);
  });

  it('flags a job that has not run for twice its interval as info', () => {
    const jobs = ok({ jobs: [{ key: 'daily_cycle', label: 'Ciclo diario', schedule_text: 'Todos los días', last_run_at: hoursAgo(50) }] } as never);
    expect(buildAttentionItems(inputs({ jobs }), NOW).items).toMatchObject([{ severity: 'info', title: 'Ciclo diario va atrasada' }]);
  });

  it('flags crypto prices older than one day', () => {
    const crypto = ok({ items: [{ as_of: hoursAgo(30) }] } as never);
    expect(buildAttentionItems(inputs({ crypto }), NOW).items[0]?.title).toBe('Precios de cripto desactualizados');
  });

  it('flags missing Gemini, Telegram and Finnhub configuration without exposing keys', () => {
    const result = buildAttentionItems(
      inputs({ ai: ok({ configured: false }), telegram: telegram({ configured: false }), news: ok({ configured: false, items: [] } as never) }),
      NOW,
    );
    expect(result.items.map((i) => i.title)).toEqual(['Falta configurar Finnhub', 'Falta configurar Gemini', 'Falta configurar Telegram']);
  });

  it('marks a pending constancia as info before Feb 1 and warning after', () => {
    const early = buildAttentionItems(inputs({ retentions: retentions(2025, []) }), new Date('2026-01-15T12:00:00'));
    const late = buildAttentionItems(inputs({ retentions: retentions(2025, []) }), new Date('2026-02-02T12:00:00'));
    expect(early.items).toMatchObject([{ severity: 'info', title: 'Aún no importas la constancia de 2025' }]);
    expect(late.items[0]?.severity).toBe('warning');
    expect(buildAttentionItems(inputs({ retentions: retentions(2025, [{}]) }), NOW).items).toEqual([]);
  });

  it('sorts by severity then title, caps at 6 and reports the rest', () => {
    const result = buildAttentionItems(
      inputs({
        ai: ok({ configured: false }),
        telegram: telegram({ configured: false, recent_notifications: [{ created_at: hoursAgo(1), kind: 'job_failure', title: 'x', status: 'sent' }] }),
        news: ok({ configured: false, items: [] } as never),
        crypto: ok({ items: [{ as_of: hoursAgo(30) }] } as never),
        jobs: ok({ jobs: [{ key: 'daily_cycle', label: 'Ciclo', schedule_text: 'd', last_run_at: hoursAgo(60) }, { key: 'weekly_retrain', label: 'Reentreno', schedule_text: 'd', last_run_at: hoursAgo(400) }] } as never),
        retentions: retentions(2025, []),
      }),
      NOW,
    );
    expect(result.items).toHaveLength(6);
    expect(result.hiddenCount).toBe(2);
    expect(result.items[0]?.severity).toBe('warning');
    expect(result.items[1]?.severity).toBe('warning');
  });

  it('lists failed sources as unavailable', () => {
    const result = buildAttentionItems(inputs({ jobs: { data: null, error: 'boom' } }), NOW);
    expect(result.unavailable).toEqual([{ source: 'jobs', label: 'tareas programadas', detail: 'boom' }]);
  });
});
