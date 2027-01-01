import { useDocumentTheme } from '../lib/theme.ts';
import { cn } from '../lib/cn.ts';

const WIDGET_ORIGIN = 'https://www.tradingview-widget.com';

interface TradingViewFrameProps {
  /** Widget name as in TradingView's embed script, e.g. `stock-heatmap`. */
  widget: 'stock-heatmap' | 'etf-heatmap' | 'crypto-coins-heatmap' | 'advanced-chart' | 'events' | 'screener';
  /** Accessible name of the frame. */
  title: string;
  settings: Record<string, unknown>;
  /** `EXCHANGE:NAME`, for the widgets that show one symbol. */
  symbol?: string;
  /** Sets the frame height; the widget fills it. */
  className: string;
}

/**
 * A TradingView widget in a plain cross-origin iframe. TradingView's own embed
 * script is never loaded, because it would run inside Faro's page, next to
 * private data. Display only: nothing here may feed the model or the database
 * (TradingView's terms), and the attribution line must stay.
 */
export function TradingViewFrame({ widget, title, settings, symbol, className }: TradingViewFrameProps) {
  const theme = useDocumentTheme();
  const query = new URLSearchParams({ locale: 'es', ...(symbol ? { symbol } : {}) });
  // The chart reads `theme`; every other widget reads `colorTheme`.
  const config = { ...settings, ...(symbol ? { symbol } : {}), colorTheme: theme, theme, width: '100%', height: '100%' };
  const src = `${WIDGET_ORIGIN}/embed-widget/${widget}/?${query}#${encodeURIComponent(JSON.stringify(config))}`;

  return (
    <div className="space-y-2">
      <iframe
        // A new frame per URL: a hash change alone neither reloads the widget nor keeps the history clean.
        key={src}
        src={src}
        title={title}
        loading="lazy"
        // Without allow-same-origin the widget opens but gets no data.
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="origin"
        className={cn('block w-full rounded-lg border border-hairline/60 bg-inset', className)}
      />
      <p className="text-xs text-ink-muted">
        Datos y gráficos de{' '}
        <a
          href="https://es.tradingview.com/"
          target="_blank"
          rel="noreferrer"
          className="rounded text-cobalt underline underline-offset-2 focus-ring"
        >
          TradingView
        </a>
        . Necesita internet: TradingView recibe tu dirección IP y lo que consultas aquí, nunca tus datos de Faro.
      </p>
    </div>
  );
}
