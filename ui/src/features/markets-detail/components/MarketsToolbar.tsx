import { IconPlayerPause, IconPlayerPlay, IconRefresh } from '@tabler/icons-react';
import { AssetSwitcher, Watchlist } from '../../../components/AssetSwitcher.tsx';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import { MissingData } from '../../../components/ui/MissingData.tsx';
import type { useAssetMemory } from '../../../hooks/useAssetMemory.ts';
import type { Asset, OperationalAlertsResponse, SystemHealthResponse } from '../types.ts';
import { RelativeTime, SourceRibbon, StatusPill } from './StatusPill.tsx';
import { SystemStatusButton } from './SystemStatusButton.tsx';

export function MarketsToolbar({
  systemHealth,
  operationalAlerts,
  alertsError,
  healthLoading,
  onRefreshHealth,
  onRetryAlerts,
  source,
  loading,
  lastFetchAt,
  autoRefresh,
  onToggleAutoRefresh,
  onRefreshData,
  assets,
  assetsLoading,
  assetsError,
  onRetryAssets,
  selectedTicker,
  onSelectTicker,
  assetMemory,
}: {
  systemHealth: SystemHealthResponse | null;
  operationalAlerts: OperationalAlertsResponse | null;
  alertsError?: string;
  healthLoading: boolean;
  onRefreshHealth: () => void;
  onRetryAlerts: () => void;
  source?: string;
  loading: boolean;
  lastFetchAt: number | null;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshData: () => void;
  assets: Asset[];
  assetsLoading: boolean;
  assetsError: string | null;
  onRetryAssets: () => void;
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  assetMemory: ReturnType<typeof useAssetMemory>;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-normal text-ink">Mercados</h1>
          <p className="text-xs text-ink-secondary">Análisis de mercado e indicadores de riesgo (informativo)</p>
        </div>

        <div className="flex items-center gap-2">
          <SystemStatusButton
            health={systemHealth}
            alerts={operationalAlerts}
            alertsError={alertsError}
            onRetryAlerts={onRetryAlerts}
            loading={healthLoading}
            onRefresh={onRefreshHealth}
          />
          <StatusPill source={source} loading={loading} />
          {lastFetchAt ? (
            <span className="hidden text-xs text-ink-muted md:inline">
              <RelativeTime since={lastFetchAt} />
            </span>
          ) : null}
          <IconButton
            onClick={onToggleAutoRefresh}
            aria-pressed={autoRefresh}
            className={
              autoRefresh
                ? 'border-cobalt/50 bg-cobalt/15 text-cobalt hover:border-cobalt/50 hover:text-cobalt'
                : 'border-hairline/70 bg-surface-2 text-ink-secondary hover:border-cobalt/50 hover:bg-inset hover:text-ink'
            }
            aria-label={autoRefresh ? 'Desactivar auto-actualización' : 'Activar auto-actualización cada 60s'}
            tooltip={autoRefresh ? 'Pausar actualización automática (60 s)' : 'Actualizar automáticamente cada 60 s'}
            side="bottom"
            icon={
              autoRefresh ? (
                <IconPlayerPause aria-hidden="true" size={16} stroke={1.75} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={16} stroke={1.75} />
              )
            }
          />
          <IconButton
            onClick={onRefreshData}
            className="border-hairline/70 bg-surface-2 text-ink hover:border-cobalt/50 hover:bg-inset hover:text-cobalt"
            aria-label="Actualizar datos ahora"
            tooltip="Actualizar datos del activo"
            side="bottom"
            icon={<IconRefresh aria-hidden="true" size={16} stroke={1.75} className={loading ? 'animate-spin' : ''} />}
          />
        </div>
      </div>

      <SourceRibbon source={source} />

      {assetsError ? (
        <MissingData reason={assetsError} onRetry={onRetryAssets} className="py-4" />
      ) : assetsLoading ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="w-full shrink-0 sm:w-80">
            <p className="rounded-lg border border-hairline/70 bg-inset px-3 py-2.5 text-sm text-ink-muted">
              Cargando activos…
            </p>
          </div>
        </div>
      ) : assets.length === 0 ? (
        <MissingData reason="No hay activos disponibles." onRetry={onRetryAssets} className="py-4" />
      ) : (
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="w-full shrink-0 sm:w-80">
              <AssetSwitcher
                assets={assets}
                selectedTicker={selectedTicker}
                onSelect={onSelectTicker}
                memory={assetMemory}
              />
            </div>
            <span className="shrink-0 text-xs text-ink-muted">{assets.length} activos</span>
          </div>

          <div className="min-w-0 flex-1">
            <Watchlist
              assets={assets}
              selectedTicker={selectedTicker}
              onSelect={onSelectTicker}
              memory={assetMemory}
            />
          </div>
        </div>
      )}
    </>
  );
}
