import { IconHelpCircle, IconMessageCode, IconReceipt2 } from '@tabler/icons-react';
import WarmTooltip from '../../components/reactbits/WarmTooltip.tsx';

const FORMAT_EXAMPLES = [
  {
    text: '185 comida debito tacos con amigos',
    detail: 'Gasto de $185.00 en Alimentación con cuenta Tarjeta débito y notas.',
  },
  {
    text: '$1,250.50 super credito despensa semanal',
    detail: 'Acepta signo $, comas de miles y decimales (. o ,).',
  },
  {
    text: '120 mxn uber regreso a casa',
    detail: 'Moneda opcional; sin cuenta explícita usa Efectivo.',
  },
  {
    text: '15000 sueldo debito quincena',
    detail: 'Ingreso en la categoría Sueldo.',
  },
  {
    text: '8500 ingreso-renta transferencia',
    detail: 'Usa «ingreso-renta» para ingresos por renta y «renta» para el gasto de vivienda.',
  },
];

/**
 * Static usage guide aligned with `ops/finance_bot.py` and `ops/telegram_inbox.py`.
 * The bot reads plain-text messages from `TELEGRAM_CHAT_ID` on each poll (no slash commands).
 */
export function TelegramHelpCard() {
  return (
    <section
      aria-labelledby="telegram-help-heading"
      className="rounded-xl border border-hairline/70 bg-surface p-5 md:p-6"
    >
      <div className="flex items-start gap-3">
        <WarmTooltip
          content="Guía de formato aceptado por el bot de finanzas personales en Telegram."
          side="top"
          surfaceColor="var(--color-ink)"
          inkColor="var(--color-canvas)"
        >
          <span
            tabIndex={0}
            aria-label="Ayuda sobre el formato del bot"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-surface-2 text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
          >
            <IconHelpCircle aria-hidden="true" size={18} stroke={1.75} />
          </span>
        </WarmTooltip>

        <div className="min-w-0">
          <h2 id="telegram-help-heading" className="text-base font-semibold text-ink">
            Cómo usar el bot
          </h2>
          <p className="mt-1 max-w-[70ch] text-sm text-ink-secondary">
            Envía mensajes de texto libre desde el chat autorizado (sin comandos con diagonal). El bot
            consulta los mensajes pendientes en cada sincronización programada y responde con{' '}
            <code className="rounded bg-inset px-1.5 py-0.5 font-mono text-xs text-ink">OK</code> solo
            cuando el movimiento ya quedó guardado.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-hairline/60 bg-inset p-3.5">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-ink-muted">
          <WarmTooltip
            content="Estructura que espera el bot de Telegram para registrar cada movimiento."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Sintaxis del mensaje"
              className="inline-flex items-center text-beam focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconMessageCode aria-hidden="true" size={15} stroke={1.75} />
            </span>
          </WarmTooltip>
          <span>Formato aceptado</span>
        </div>
        <p className="mt-2 font-mono text-sm font-medium text-ink">
          &lt;monto&gt; [moneda] &lt;categoría&gt; [cuenta] [notas...]
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
        <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-3">
          <dt className="font-semibold text-ink">Monto y moneda (opcional)</dt>
          <dd className="mt-1 leading-relaxed text-ink-secondary">
            Número positivo (máximo $1,000,000,000.00); acepta <code className="font-mono text-ink">$</code>,
            miles con coma y hasta 2 decimales con punto o coma. Puedes escribir{' '}
            <code className="font-mono text-ink">mxn</code>, <code className="font-mono text-ink">usd</code>{' '}
            o <code className="font-mono text-ink">eur</code> después del monto para validarlo contra la
            cuenta. Por Telegram solo se registran cuentas en moneda base (<strong className="text-ink">MXN</strong>);
            movimientos en otra divisa se capturan en la app con su tipo de cambio.
          </dd>
        </div>

        <div className="rounded-lg border border-hairline/50 bg-surface-2/60 p-3">
          <dt className="font-semibold text-ink">Categoría y cuenta (opcional)</dt>
          <dd className="mt-1 leading-relaxed text-ink-secondary">
            Usa el nombre exacto de la categoría o una palabra equivalente (sin importar acentos): gastos como{' '}
            <code className="font-mono text-ink">comida</code>, <code className="font-mono text-ink">super</code>,{' '}
            <code className="font-mono text-ink">uber</code>, <code className="font-mono text-ink">gasolina</code>,{' '}
            <code className="font-mono text-ink">renta</code>, <code className="font-mono text-ink">luz</code>,{' '}
            <code className="font-mono text-ink">farmacia</code>, <code className="font-mono text-ink">cine</code>;
            ingresos como <code className="font-mono text-ink">sueldo</code>,{' '}
            <code className="font-mono text-ink">honorarios</code>,{' '}
            <code className="font-mono text-ink">ingreso-renta</code>,{' '}
            <code className="font-mono text-ink">dividendos</code>. Cuentas:{' '}
            <code className="font-mono text-ink">efectivo</code>, <code className="font-mono text-ink">debito</code>,{' '}
            <code className="font-mono text-ink">credito</code>/<code className="font-mono text-ink">tarjeta</code>,{' '}
            <code className="font-mono text-ink">ahorro</code> (por defecto <strong className="text-ink">Efectivo</strong>).
            La palabra <code className="font-mono text-ink">rentas</code> se rechaza por ambigüedad.
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-ink-muted">
          <WarmTooltip
            content="Ejemplos válidos de mensajes que puedes enviar al bot."
            side="top"
            surfaceColor="var(--color-ink)"
            inkColor="var(--color-canvas)"
          >
            <span
              tabIndex={0}
              aria-label="Ejemplos de mensajes"
              className="inline-flex items-center text-cobalt focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60"
            >
              <IconReceipt2 aria-hidden="true" size={15} stroke={1.75} />
            </span>
          </WarmTooltip>
          <span>Ejemplos válidos</span>
        </div>

        <ul className="mt-2.5 space-y-2">
          {FORMAT_EXAMPLES.map((example) => (
            <li
              key={example.text}
              className="flex flex-col gap-1 rounded-lg border border-hairline/50 bg-surface-2/60 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <code className="font-mono font-medium text-ink">{example.text}</code>
              <span className="text-ink-secondary">{example.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
