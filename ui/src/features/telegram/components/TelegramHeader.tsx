import { IconAlertTriangle, IconKeyOff, IconRefresh } from '@tabler/icons-react';
// Official Telegram logo fetched via https://api.svgl.app?search=telegram
// Source: https://svgl.app/library/telegram.svg — brand logo belongs to Telegram.
import telegramLogo from '../../../assets/brands/telegram.svg';
import WarmTooltip from '../../../components/reactbits/WarmTooltip.tsx';
import { IconButton } from '../../../components/ui/IconButton.tsx';
import type { TelegramStatusResponse } from '../../home/types.ts';

export function TelegramHeader({
  status,
  statusError,
  isRefreshing,
  onRefresh,
  embedded = false,
}: {
  status: TelegramStatusResponse | null;
  statusError: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  /** Rendered inside Ajustes: the section title is an h2, not the page h1. */
  embedded?: boolean;
}) {
  const Heading = embedded ? 'h2' : 'h1';
  return (
    <>
      <header className="flex flex-col gap-4 rounded-xl border border-hairline/70 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div className="flex items-center gap-4">
          <WarmTooltip
            content="Integración con Telegram para alertas y registro rápido de finanzas."
            side="bottom"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              role="img"
              tabIndex={0}
              aria-label="Logotipo oficial de Telegram"
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline/70 bg-surface-2 p-2 focus-ring touch-target"
            >
              <img src={telegramLogo} alt="" aria-hidden="true" className="h-8 w-8 object-contain" />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <Heading id="telegram-heading" className="font-display text-2xl font-semibold text-ink md:text-3xl">
              Bot de Telegram
            </Heading>
            <p className="mt-1 text-sm text-ink-secondary">
              Estado de sincronización, reglas de notificación y formato para registrar movimientos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <IconButton
            aria-label="Actualizar estado del bot"
            tooltip="Actualizar estado, reglas y próxima sincronización"
            disabled={isRefreshing}
            onClick={onRefresh}
            icon={
              <IconRefresh
                aria-hidden="true"
                size={18}
                stroke={1.75}
                className={isRefreshing ? 'animate-spin' : undefined}
              />
            }
          />
        </div>
      </header>

      {status && !status.configured ? (
        <aside
          role="status"
          aria-label="Configuración requerida del bot de Telegram"
          className="flex items-start gap-3 rounded-xl border border-status-warning/50 bg-status-warning/10 p-4 text-sm text-ink"
        >
          <WarmTooltip
            content="Falta configurar TELEGRAM_BOT_TOKEN en el archivo .env."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              role="img"
              tabIndex={0}
              aria-label="Bot sin token configurado"
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-status-warning/40 bg-surface text-status-warning focus-ring touch-target"
            >
              <IconKeyOff aria-hidden="true" size={18} stroke={1.75} />
            </span>
          </WarmTooltip>

          <div className="min-w-0">
            <p className="font-semibold text-ink">El bot de Telegram no está configurado</p>
            <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-secondary">
              Define <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">TELEGRAM_BOT_TOKEN</code>{' '}
              (y <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">TELEGRAM_CHAT_ID</code>)
              en tu archivo <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-ink">.env</code>{' '}
              y reinicia el servidor local para habilitar las alertas y la sincronización de gastos. Por
              seguridad, el token nunca se expone en la interfaz.
            </p>
          </div>
        </aside>
      ) : null}

      {statusError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-critical/50 bg-status-critical/10 p-4 text-sm text-ink"
        >
          <div className="flex items-center gap-2.5 text-status-critical">
            <WarmTooltip
              content="Error al consultar el estado del bot."
              side="top"
              surfaceColor="var(--color-ink)"
              inkColor="var(--color-canvas)"
            >
              <span
                role="img"
                tabIndex={0}
                aria-label="Error de conexión"
                className="inline-flex items-center focus-ring touch-target"
              >
                <IconAlertTriangle aria-hidden="true" size={18} stroke={1.75} />
              </span>
            </WarmTooltip>
            <span className="text-ink">{statusError}</span>
          </div>

          <WarmTooltip
            content="Volver a consultar el estado del bot"
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-cobalt/60 hover:text-cobalt focus-ring touch-target"
            >
              <IconRefresh aria-hidden="true" size={14} stroke={1.75} />
              Reintentar
            </button>
          </WarmTooltip>
        </div>
      ) : null}
    </>
  );
}
