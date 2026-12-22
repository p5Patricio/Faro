"""Daily valuation of a hypothetical (simulated) portfolio.

Pure functions, no database. A trade is priced at the real close of its trade
date (or the last close before it), converted to MXN with the ``MXN=X`` close
of that day. The same cash flows are replayed into benchmark indices so the
portfolio can be compared with "the same money in the S&P 500 / IPC".

Cash dividends are paid on shares held before each ex-dividend date, converted
to MXN with that day's ``MXN=X`` close, and kept as cash (not reinvested). They
count in the portfolio value; the benchmarks are price indices without them.

Money is ``Decimal`` internally and integer MXN cents in the output.
Informational only: nothing here is a forecast or advice.
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

PriceSeries = list[tuple[date, Decimal]]  # ascending by date


class SimulationError(ValueError):
    """A trade the simulation cannot honor (no price yet, selling more than held)."""


@dataclass(frozen=True)
class SimTrade:
    ticker: str
    side: str  # "buy" | "sell"
    trade_date: date
    quantity: Decimal
    fee_cents: int = 0


def format_quantity(quantity: Decimal) -> str:
    """Plain decimal text without trailing zeros or exponent (10, not 1E+1)."""
    return format(quantity.normalize(), "f")


def currency_for(ticker: str) -> str | None:
    """MXN for BMV listings and the IPC, USD for US listings and crypto pairs;
    None for markets the simulator does not convert yet (CAD, CNY...)."""
    upper = ticker.upper()
    if upper.endswith(".MX") or upper == "^MXX":
        return "MXN"
    if "." in upper or upper.endswith("=X") or (upper.startswith("^") and upper != "^GSPC"):
        return None
    return "USD"


def close_on(series: PriceSeries, day: date) -> Decimal | None:
    """Close of ``day`` or, if the market was shut, the last close before it."""
    index = bisect_right(series, (day, Decimal("Infinity"))) - 1
    return series[index][1] if index >= 0 else None


def _cents(value: Decimal) -> int:
    return int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


class _Pricer:
    def __init__(self, prices: dict[str, PriceSeries], fx: PriceSeries) -> None:
        self.prices = prices
        self.fx = fx

    def mxn(self, ticker: str, day: date) -> Decimal | None:
        close = close_on(self.prices.get(ticker, []), day)
        if close is None:
            return None
        if currency_for(ticker) == "MXN":
            return close
        rate = close_on(self.fx, day)
        return close * rate if rate is not None else None


def simulate(
    trades: list[SimTrade],
    prices: dict[str, PriceSeries],
    fx: PriceSeries,
    benchmarks: dict[str, PriceSeries],
    dividends: dict[str, PriceSeries] | None = None,
) -> dict[str, Any]:
    """Replay ``trades`` day by day from the first trade to the last price.

    Returns ``positions``, ``series`` (one row per trading day with the
    portfolio value, the net money put in, and each benchmark's value) and
    ``summary``. Raises :class:`SimulationError` for an unpriceable trade or a
    sale larger than the holding.
    """
    if not trades:
        return {"positions": [], "series": [], "summary": None}
    pricer = _Pricer({**prices, **benchmarks}, fx)
    ordered = sorted(trades, key=lambda trade: trade.trade_date)
    days = sorted(
        {day for ticker in {t.ticker for t in ordered} for day, _ in prices.get(ticker, [])
         if day >= ordered[0].trade_date}
    )
    holdings: dict[str, Decimal] = {}
    bench_units = {name: Decimal(0) for name in benchmarks}
    invested = Decimal(0)
    cash_dividends = Decimal(0)
    events = sorted(
        (ex_date, ticker, amount) for ticker, rows in (dividends or {}).items() for ex_date, amount in rows
        if ex_date > ordered[0].trade_date
    )
    event_cursor = 0
    cursor = 0
    series: list[dict[str, Any]] = []

    def apply(trade: SimTrade) -> None:
        nonlocal invested
        unit_price = pricer.mxn(trade.ticker, trade.trade_date)
        if unit_price is None:
            raise SimulationError(f"No hay precio de {trade.ticker} para el {trade.trade_date.isoformat()}.")
        fee = Decimal(trade.fee_cents) / 100
        held = holdings.get(trade.ticker, Decimal(0))
        if trade.side == "sell":
            if trade.quantity > held:
                raise SimulationError(f"No puedes vender más {trade.ticker} de los que tienes en la simulación.")
            cash = trade.quantity * unit_price - fee
            holdings[trade.ticker] = held - trade.quantity
        else:
            cash = -(trade.quantity * unit_price + fee)
            holdings[trade.ticker] = held + trade.quantity
        invested -= cash
        for name in benchmarks:
            bench_price = pricer.mxn(name, trade.trade_date)
            if bench_price:
                bench_units[name] = max(Decimal(0), bench_units[name] - cash / bench_price)

    def pay_dividend(ex_date: date, ticker: str, amount: Decimal) -> None:
        nonlocal cash_dividends
        held = holdings.get(ticker, Decimal(0))
        if held <= 0:
            return
        if currency_for(ticker) == "MXN":
            cash_dividends += held * amount
        elif (rate := close_on(fx, ex_date)) is not None:
            cash_dividends += held * amount * rate

    for day in days:
        # Entitlement: shares owned before the ex-date, i.e. trades dated strictly before it.
        while event_cursor < len(events) and events[event_cursor][0] <= day:
            ex_date, ticker, amount = events[event_cursor]
            while cursor < len(ordered) and ordered[cursor].trade_date < ex_date:
                apply(ordered[cursor])
                cursor += 1
            pay_dividend(ex_date, ticker, amount)
            event_cursor += 1
        while cursor < len(ordered) and ordered[cursor].trade_date <= day:
            apply(ordered[cursor])
            cursor += 1
        value = cash_dividends + sum(
            (qty * (pricer.mxn(ticker, day) or Decimal(0)) for ticker, qty in holdings.items()), Decimal(0)
        )
        row: dict[str, Any] = {
            "date": day.isoformat(), "value_cents": _cents(value), "invested_cents": _cents(invested),
            "dividends_cents": _cents(cash_dividends),
        }
        for name, units in bench_units.items():
            row[name] = _cents(units * (pricer.mxn(name, day) or Decimal(0)))
        series.append(row)
    while cursor < len(ordered):  # trades after the last price still validate
        apply(ordered[cursor])
        cursor += 1

    last_day = days[-1] if days else ordered[-1].trade_date
    positions = [
        {"ticker": ticker, "quantity": format_quantity(qty),
         "value_cents": _cents(qty * (pricer.mxn(ticker, last_day) or Decimal(0)))}
        for ticker, qty in sorted(holdings.items()) if qty > 0
    ]
    summary = None
    if series:
        last = series[-1]
        gain = last["value_cents"] - last["invested_cents"]
        summary = {
            "as_of": last["date"],
            "value_cents": last["value_cents"],
            "invested_cents": last["invested_cents"],
            "gain_cents": gain,
            "gain_pct": round(gain / last["invested_cents"] * 100, 2) if last["invested_cents"] > 0 else None,
            "dividends_cents": last["dividends_cents"],
            "benchmarks": {name: last[name] for name in benchmarks},
        }
    return {"positions": positions, "series": series, "summary": summary}
