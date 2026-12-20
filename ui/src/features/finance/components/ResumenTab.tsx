import type { ReactNode } from 'react';
import { IconAlertTriangle, IconTrendingDown, IconTrendingUp, IconWallet } from '@tabler/icons-react';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { SkeletonLines, SkeletonMetrics } from '../../../components/ui/Skeleton.tsx';
import { apiErrorDetail } from '../../../lib/apiError.ts';
import { cn } from '../../../lib/cn.ts';
import { useCategorizeMutation, useFinanceRecurringBills, useFinanceTrend } from '../hooks/useFinanceApi.ts';
import { BASE_CURRENCY, formatCents } from '../lib/format.ts';
import type { FinanceSummary } from '../types.ts';
import { FixedBillsCard } from './FixedBillsCard.tsx';
import { SpendingBars } from './SpendingBars.tsx';
import { TrendCard } from './TrendCard.tsx';

const BUTTON_CLASS =
  'focus-ring touch-target inline-flex h-9 items-center justify-center rounded-lg border border-cobalt/30 bg-cobalt/10 px-3.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/15 disabled:opacity-60';

interface ResumenTabProps {
  summary: FinanceSummary | null;
  month: string;
  loading: boolean;
  error: string | null;
  onAddTransaction: () => void;
  onGoToBills: () => void;
  /** `categoryId` undefined = all movements, null = only uncategorized. */
  onReviewMovements: (categoryId?: string | null) => void;
}

/** The month at a glance: three headline tiles, the review banner, spending bars, fixed bills and the 6-month trend. */
export function ResumenTab({ summary, month, loading, error, onAddTransaction, onGoToBills, onReviewMovements }: ResumenTabProps) {
  const bills = useFinanceRecurringBills();
  const trend = useFinanceTrend(month);

  if (error) {
    return (
      <EmptyState
        variant="error"
        icon={<IconAlertTriangle aria-hidden="true" size={24} stroke={1.75} />}
        title="No se pudo cargar el resumen"
      />
    );
  }
  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <SkeletonMetrics count={3} />
        <SkeletonLines rows={3} />
      </div>
    );
  }

  const monthly = summary?.monthly_summary;
  if (!monthly || !monthly.data_sufficient) {
    return (
      <EmptyState
        icon={<IconWallet aria-hidden="true" size={24} stroke={1.75} />}
        title="Todavía no hay transacciones este mes"
        hint="Registra tus movimientos para ver tu resumen aquí."
        action={
          <button type="button" onClick={onAddTransaction} className={BUTTON_CLASS}>
            Registrar primer movimiento
          </button>
        }
      />
    );
  }

  const short = monthly.net_cents < 0;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile label="Entró" value={formatCents(monthly.income_cents, BASE_CURRENCY)} />
        <Tile label="Salió" value={formatCents(monthly.expense_cents, BASE_CURRENCY)} />
        <Tile
          label={short ? 'Faltó' : 'Sobró'}
          value={formatCents(Math.abs(monthly.net_cents), BASE_CURRENCY)}
          tone={short ? 'bad' : 'good'}
          icon={short ? <IconTrendingDown aria-hidden="true" size={18} stroke={1.75} /> : <IconTrendingUp aria-hidden="true" size={18} stroke={1.75} />}
          caption={short ? 'Gastaste más de lo que entró' : undefined}
        />
      </div>

      <CategorizeBanner count={monthly.uncategorized_count ?? 0} month={month} onReview={() => onReviewMovements(null)} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <SpendingBars breakdown={summary?.category_breakdown ?? []} onSelectCategory={(id) => onReviewMovements(id)} />
        <FixedBillsCard bills={bills.data} onGoToBills={onGoToBills} />
      </div>
      <TrendCard trend={trend.data} loading={trend.loading} error={trend.error} currentMonth={month} />
    </div>
  );
}

function Tile({ label, value, tone, icon, caption }: { label: string; value: string; tone?: 'good' | 'bad'; icon?: ReactNode; caption?: string }) {
  return (
    <div
      className={cn(
        'rounded-2xl border bg-surface px-5 py-4',
        tone === 'bad' ? 'border-status-critical/50 bg-status-critical/[0.06]' : 'border-hairline',
      )}
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {label}
        {icon ? <span className={tone === 'bad' ? 'text-status-critical' : 'text-status-good'}>{icon}</span> : null}
      </p>
      <p
        className={cn(
          'font-display mt-2 text-[32px] leading-none tabular-nums',
          tone === 'good' ? 'text-status-good' : tone === 'bad' ? 'text-status-critical' : 'text-ink',
        )}
      >
        {value}
      </p>
      {caption ? <p className="mt-2 text-xs text-ink-secondary">{caption}</p> : null}
    </div>
  );
}

function CategorizeBanner({ count, month, onReview }: { count: number; month: string; onReview: () => void }) {
  const categorize = useCategorizeMutation(month);
  const result = categorize.data;
  if (count <= 0 && !result) return null;

  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-beam/40 bg-beam/10 px-4 py-3">
      <p className="text-sm text-ink">
        {result
          ? `Se ordenaron ${result.categorized} movimientos.`
          : categorize.isError
            ? apiErrorDetail(categorize.error, 'No se pudo ordenar automáticamente.')
            : `Faltan ${count} movimientos por revisar.`}
      </p>
      <div className="flex gap-2">
        <button type="button" className={BUTTON_CLASS} disabled={categorize.isPending} onClick={() => categorize.mutate()}>
          Ordenar automáticamente
        </button>
        <button type="button" className={BUTTON_CLASS} onClick={onReview}>
          Revisar
        </button>
      </div>
    </div>
  );
}
