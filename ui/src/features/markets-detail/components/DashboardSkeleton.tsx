import { SkeletonLines, SkeletonMetrics, SkeletonTable } from '../../../components/ui/Skeleton.tsx';

export function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando panel">
      <section className="rounded-lg border border-hairline/70 bg-surface p-5">
        <SkeletonLines rows={2} className="w-64" />
        <div className="mt-4 flex flex-wrap gap-6">
          <SkeletonLines rows={2} className="w-24" />
          <SkeletonLines rows={2} className="w-24" />
          <SkeletonLines rows={2} className="w-24" />
        </div>
      </section>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="rounded-lg border border-hairline/70 bg-surface p-4">
          <SkeletonLines rows={1} className="mb-4 w-28" />
          <div className="h-[420px] rounded-lg border border-hairline/60 bg-inset" />
        </section>
        <div className="space-y-5">
          <section className="rounded-lg border border-hairline/70 bg-surface p-4">
            <SkeletonMetrics count={4} />
          </section>
          <section className="rounded-lg border border-hairline/70 bg-surface p-4">
            <SkeletonLines rows={3} />
          </section>
        </div>
      </div>
      <section className="rounded-lg border border-hairline/70 bg-surface p-4">
        <SkeletonTable rows={3} />
      </section>
    </div>
  );
}
