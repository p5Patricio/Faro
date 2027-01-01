// Faro does not store the exchange. Every ticker here and the NYSE default for
// the rest of the S&P 100 were checked against TradingView on 2027-01-01.
const NASDAQ = new Set(
  (
    'AAPL ADBE AMAT AMD AMGN AMZN AVGO BKNG CMCSA COST CSCO GILD GM GOOG GOOGL HON INTC INTU ISRG ' +
    'LIN LRCX MDLZ META MSFT MU NFLX NVDA PEP PLTR QCOM SBUX TMUS TSLA TXN WMT'
  ).split(' '),
);

/** TradingView's `EXCHANGE:NAME` for a Yahoo ticker of the Señales page. A wrong exchange shows an error, never another company. */
export function tradingViewSymbol(ticker: string): string {
  if (ticker.endsWith('-USD')) return `BINANCE:${ticker.slice(0, -'-USD'.length)}USDT`;
  return `${NASDAQ.has(ticker) ? 'NASDAQ' : 'NYSE'}:${ticker.replace('-', '.')}`;
}
