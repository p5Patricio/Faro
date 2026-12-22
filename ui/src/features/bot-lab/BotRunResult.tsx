import { Panel } from '../../components/ui/Panel.tsx';
import { formatShortDate } from '../finance/lib/format.ts';
import type { RunResult } from './api.ts';
import { EquityChart } from './EquityChart.tsx';
import { BODY, HEAD, money, percent } from './styles.ts';

const VERDICT: Record<RunResult['verdict'], string> = {
  consistent: 'Le ganó a comprar y mantener en las dos mitades del periodo. Es una buena señal, no una garantía.',
  mixed: 'Terminó arriba de comprar y mantener, pero no en las dos mitades del periodo: pudo ser suerte.',
  lost: 'No le ganó a comprar y mantener los mismos activos.',
};

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-hairline/70 bg-surface p-4">
      <p className="text-xs text-ink-secondary">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-[11px] text-ink-muted">{hint}</p>
    </div>
  );
}

const growth = (total: number, yearly: number | null) =>
  yearly === null ? percent(total) : `${percent(total)} en total, ${percent(yearly)} al año`;

export function BotRunResult({ result }: { result: RunResult }) {
  const { bot, hold } = result;
  return (
    <div className="space-y-4">
      <Panel title={`Resultado del ${formatShortDate(result.from)} al ${formatShortDate(result.to)}`}>
        <div className="space-y-4">
          <p role="status" className="text-base font-medium text-ink">{VERDICT[result.verdict]}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Bot" value={money(bot.final_cents)} hint={growth(bot.return_pct, bot.yearly_return_pct)} />
            <Tile label="Comprar y mantener" value={money(hold.final_cents)} hint={growth(hold.return_pct, hold.yearly_return_pct)} />
            <Tile label="Costos del bot" value={money(bot.costs_cents)} hint={`${bot.costs_pct.toFixed(2)}% del capital, ${bot.trades} operaciones`} />
            <Tile label="Peor caída del bot" value={percent(bot.max_drawdown_pct)} hint={`Comprar y mantener: ${percent(hold.max_drawdown_pct)}`} />
          </div>
          <EquityChart series={result.series} />
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="¿Funcionó en las dos mitades?">
          <table className="w-full text-sm">
            <thead className={HEAD}><tr><th scope="col">Periodo</th><th scope="col">Bot</th><th scope="col">Mantener</th><th scope="col">¿Ganó?</th></tr></thead>
            <tbody className={BODY}>
              {result.halves.map((half) => (
                <tr key={half.from}>
                  <td>{formatShortDate(half.from)} – {formatShortDate(half.to)}</td>
                  <td className="tabular-nums">{percent(half.bot_pct)}</td>
                  <td className="tabular-nums">{percent(half.hold_pct)}</td>
                  <td>{half.won ? 'Sí' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="El mismo bot en cada broker">
          <table className="w-full text-sm">
            <thead className={HEAD}><tr><th scope="col">Broker</th><th scope="col">Valor final</th><th scope="col">Rendimiento</th><th scope="col">Costos</th></tr></thead>
            <tbody className={BODY}>
              {result.brokers.map((row) => (
                <tr key={row.broker}>
                  <td>{row.label}</td>
                  <td className="tabular-nums">{money(row.final_cents)}</td>
                  <td className="tabular-nums">{percent(row.return_pct)}</td>
                  <td className="tabular-nums">{money(row.costs_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <Panel title="Últimas operaciones">
        {result.recent_trades.length === 0 ? (
          <p className="text-sm text-ink-secondary">El bot no operó en este periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={HEAD}><tr><th scope="col">Fecha</th><th scope="col">Operación</th><th scope="col">Clave</th><th scope="col">Monto</th><th scope="col">Comisión</th></tr></thead>
              <tbody className={BODY}>
                {result.recent_trades.map((trade) => (
                  <tr key={`${trade.date}-${trade.ticker}-${trade.side}`}>
                    <td>{formatShortDate(trade.date)}</td>
                    <td>{trade.side === 'buy' ? 'Compra' : 'Venta'}</td>
                    <td className="font-mono">{trade.ticker}</td>
                    <td className="tabular-nums">{money(trade.amount_cents)}</td>
                    <td className="tabular-nums">{money(trade.cost_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="text-xs text-ink-muted">{result.disclaimer}</p>
    </div>
  );
}
