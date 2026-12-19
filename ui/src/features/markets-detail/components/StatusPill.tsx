import { useEffect, useState } from 'react';
import {
  IconActivity,
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleMinus,
} from '@tabler/icons-react';

export function StatusPill({ source, loading }: { source?: string; loading: boolean }) {
  if (loading) {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconActivity aria-hidden="true" size={16} stroke={1.75} className="animate-pulse text-cobalt" />
        Actualizando
      </span>
    );
  }

  if (source === 'prediction') {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconCircleCheck aria-hidden="true" size={16} stroke={1.75} className="text-status-good" />
        Modelo activo
      </span>
    );
  }

  if (source === 'fallback_indicators') {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-secondary">
        <IconCircleMinus aria-hidden="true" size={16} stroke={1.75} className="text-status-warning" />
        Indicadores
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-hairline/70 bg-surface-2 px-3 py-2 text-sm text-ink-muted">
      <IconCircleMinus aria-hidden="true" size={16} stroke={1.75} className="text-ink-muted" />
      Falta información
    </span>
  );
}

export function RelativeTime({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const id = window.setInterval(update, 15_000);
    return () => window.clearInterval(id);
  }, [since]);
  const secs = Math.max(0, Math.round((now - since) / 1000));
  const label =
    secs < 45
      ? `hace ${secs}s`
      : secs < 3600
        ? `hace ${Math.round(secs / 60)} min`
        : `hace ${Math.round(secs / 3600)} h`;
  return <span title={`Actualizado ${label}`}>Actualizado {label}</span>;
}

export function SourceRibbon({ source }: { source?: string }) {
  if (!source || source === 'prediction') return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-sm text-ink"
    >
      <IconAlertTriangle aria-hidden="true" size={16} stroke={1.75} className="mt-0.5 shrink-0 text-status-warning" />
      <p>
        Sin modelo versionado para este activo: se muestran indicadores técnicos, no una predicción del modelo.
      </p>
    </div>
  );
}
