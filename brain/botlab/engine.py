"""Rule-based trading bots replayed over stored daily closes, with real broker costs.

Pure functions, no database. The rules that keep a replay honest:

- A decision on day N only sees closes before day N and is filled at the close of day N.
- Every order pays the broker's commission plus slippage, and the first deposit pays the
  currency conversion. Long only, no leverage: a bot can never spend more than its cash.
- The result is always compared with buying the same tickers once and holding them.

- Every rule reinvests its dividends, so a bot never wins just because holding left them idle.

Money is ``Decimal`` MXN internally and integer cents in the output. Dividends count before
taxes. Taxes are not simulated. Informational only: not a forecast or advice.
"""

from __future__ import annotations

from bisect import bisect_left
from dataclasses import dataclass, replace
from datetime import date
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from math import sqrt
from statistics import pstdev
from typing import Any

from brain.simulator.valuation import PriceSeries, close_on
from brain.trading_costs import BROKERS, deposit_cost, market_for, order_cost

TREND_BARS = 200
MOMENTUM_BARS = 126
MIN_DAYS = 60
REBALANCE_BAND = Decimal("0.01")
MAX_REINVEST_FEE = Decimal("0.01")  # a dividend waits as cash while buying with it costs more than this
STRATEGIES = ("trend", "momentum", "rebalance", "model")
Signals = dict[str, list[tuple[date, str]]]  # ascending (date, BUY | SELL | HOLD)


class LabError(ValueError):
    """A run the lab cannot do; the message is shown to the user."""


@dataclass(frozen=True)
class LabConfig:
    strategy: str  # one of STRATEGIES, or "hold" for the comparison
    broker: str
    capital: Decimal  # MXN
    frequency: str = "monthly"  # "weekly" | "monthly"
    slippage_bps: Decimal = Decimal(5)


@dataclass(frozen=True)
class LabData:
    prices: dict[str, PriceSeries]
    fx: PriceSeries
    dividends: dict[str, PriceSeries]
    signals: Signals


def _cents(value: Decimal) -> int:
    return int((value * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def _pct(value: float | Decimal) -> float:
    return round(float(value) * 100, 2)


def _period(day: date, frequency: str) -> tuple[int, int]:
    return day.isocalendar()[:2] if frequency == "weekly" else (day.year, day.month)


def _history(series: PriceSeries, day: date) -> list[Decimal]:
    """Closes strictly before ``day``."""
    return [close for _, close in series[: bisect_left(series, (day, Decimal(0)))]]


def _market(tickers: list[str]) -> str:
    markets = [market for ticker in tickers if (market := market_for(ticker)) is not None]
    if len(markets) != len(tickers):
        raise LabError("El laboratorio solo acepta activos de EE. UU., de la BMV (.MX) y cripto (-USD).")
    if len(set(markets)) != 1:
        raise LabError("Usa activos de un solo mercado por simulación: EE. UU., BMV o cripto.")
    return markets[0]


def usable(series: PriceSeries) -> PriceSeries:
    """Drop closes no trade could happen at (zero, negative or not a number)."""
    return [(day, close) for day, close in series if close.is_finite() and close > 0]


def trading_days(strategy: str, data: LabData, start: date) -> list[date]:
    """Days of the run: from ``start``, or later if the rule still lacks history."""
    warmup = {"trend": TREND_BARS, "momentum": MOMENTUM_BARS + 1}.get(strategy, 0)
    first = start
    for ticker, series in data.prices.items():
        if len(series) <= warmup:
            raise LabError(f"No hay suficientes precios guardados de {ticker} para esta estrategia.")
        first = max(first, series[warmup][0])
        if strategy == "model":
            if not data.signals.get(ticker):
                raise LabError(f"Los modelos de Faro no tienen señales guardadas de {ticker}.")
            first = max(first, data.signals[ticker][0][0])
    days = sorted({day for series in data.prices.values() for day, _ in series if day >= first})
    if len(days) < MIN_DAYS:
        raise LabError(f"Hacen falta al menos {MIN_DAYS} días de precios para simular; hay {len(days)}.")
    return days


def _wanted(strategy: str, data: LabData, day: date, held: set[str]) -> set[str]:
    """Tickers the rule wants to own, using only what was known before ``day``."""
    tickers = list(data.prices)
    if strategy == "trend":
        wanted = set()
        for ticker in tickers:
            closes = _history(data.prices[ticker], day)[-TREND_BARS:]
            if closes[-1] > sum(closes) / len(closes):
                wanted.add(ticker)
        return wanted
    if strategy == "momentum":
        change = {}
        for ticker in tickers:
            closes = _history(data.prices[ticker], day)
            change[ticker] = closes[-1] / closes[-1 - MOMENTUM_BARS] - 1
        best = sorted(tickers, key=lambda ticker: (-change[ticker], ticker))[: _slots(strategy, len(tickers))]
        return {ticker for ticker in best if change[ticker] > 0}
    if strategy == "model":
        wanted = set(held)
        for ticker in tickers:
            rows = data.signals[ticker]
            index = bisect_left(rows, (day, "")) - 1
            if index >= 0 and rows[index][1] == "BUY":
                wanted.add(ticker)
            elif index >= 0 and rows[index][1] == "SELL":
                wanted.discard(ticker)
        return wanted
    return set(tickers)


def _slots(strategy: str, count: int) -> int:
    """How many equal parts the money is split into (momentum owns the best half)."""
    return max(1, (count + 1) // 2) if strategy == "momentum" else count


class _Account:
    def __init__(self, config: LabConfig, market: str) -> None:
        self.config, self.market = config, market
        self.cash = config.capital
        self.shares: dict[str, Decimal] = {}
        self.commission = self.slippage = self.deposit = Decimal(0)
        self.trades: list[dict[str, Any]] = []
        self.dividends: dict[str, Decimal] = {}  # received and not reinvested yet; part of ``cash``

    def trade(self, side: str, ticker: str, day: date, amount: Decimal | None, price: Decimal,
              rate: Decimal) -> None:
        """Buy or sell about ``amount`` MXN of ``ticker`` at ``price`` MXN; None sells all of it."""
        slip = self.config.slippage_bps / 10_000
        fill = price * (1 + slip if side == "buy" else 1 - slip)
        held = self.shares.get(ticker, Decimal(0))
        step = Decimal(1) if BROKERS[self.config.broker].whole_shares or self.market == "mx" else Decimal("0.000001")
        if amount is None:
            # Not derived from a price: rounding would leave a leftover the bot takes for a position.
            quantity = held
        elif side == "buy":
            budget = min(amount, self.cash)
            quantity = max(Decimal(0), budget - self._fee(side, budget, fill, rate)) / fill
            quantity = quantity.quantize(step, rounding=ROUND_DOWN)
        else:
            quantity = min(held, amount / price).quantize(step, rounding=ROUND_DOWN)
        if quantity <= 0:
            return
        notional = quantity * fill
        fee = self._fee(side, notional, fill, rate)
        self.cash += -(notional + fee) if side == "buy" else notional - fee
        self.shares[ticker] = held + (quantity if side == "buy" else -quantity)
        self.commission += fee
        self.slippage += quantity * abs(fill - price)
        self.trades.append({"date": day.isoformat(), "ticker": ticker, "side": side,
                            "amount_cents": _cents(notional), "cost_cents": _cents(fee)})

    def reinvest(self, day: date, prices: dict[str, Decimal], rate: Decimal) -> None:
        """Buy more of each held ticker with the dividends it paid."""
        for ticker, amount in sorted(self.dividends.items()):
            if self.shares.get(ticker, Decimal(0)) <= 0:
                del self.dividends[ticker]  # sold since: the money is ordinary cash now
            elif self._fee("buy", amount, prices[ticker], rate) <= amount * MAX_REINVEST_FEE:
                before = self.cash
                self.trade("buy", ticker, day, amount, prices[ticker], rate)
                self.dividends[ticker] -= before - self.cash

    def _fee(self, side: str, notional: Decimal, fill: Decimal, rate: Decimal) -> Decimal:
        return order_cost(self.config.broker, self.market, side, notional / rate, fill / rate) * rate


def replay(config: LabConfig, data: LabData, days: list[date]) -> dict[str, Any]:
    """Run one bot over ``days``. Returns daily equity, trades and what it paid."""
    market = _market(list(data.prices))
    if market not in BROKERS[config.broker].markets:
        raise LabError(f"{BROKERS[config.broker].label} no opera ese mercado.")
    account = _Account(config, market)
    weight = Decimal(1) / _slots(config.strategy, len(data.prices))
    events = sorted((day, ticker, amount) for ticker, rows in data.dividends.items() for day, amount in rows
                    if day > days[0])
    cursor, previous, equity = 0, None, []
    for day in days:
        rate = Decimal(1) if market == "mx" else close_on(data.fx, day)
        if rate is None:
            raise LabError(f"No hay tipo de cambio guardado para el {day.isoformat()}.")
        prices = {}
        for ticker, series in data.prices.items():
            close = close_on(series, day)
            if close is None:
                raise LabError(f"No hay precio guardado de {ticker} para el {day.isoformat()}.")
            prices[ticker] = close * rate
        while cursor < len(events) and events[cursor][0] <= day:
            _, ticker, amount = events[cursor]
            paid = account.shares.get(ticker, Decimal(0)) * amount * rate
            if paid > 0:
                account.cash += paid
                account.dividends[ticker] = account.dividends.get(ticker, Decimal(0)) + paid
            cursor += 1
        if previous is None:
            account.deposit = deposit_cost(config.broker, market, config.capital / rate) * rate
            account.cash -= account.deposit
        new_period = previous is None or _period(day, config.frequency) != _period(previous, config.frequency)
        if previous is None or config.strategy == "model" or (new_period and config.strategy != "hold"):
            _decide(account, data, day, prices, rate, weight)
        if new_period and config.strategy != "rebalance":  # rebalancing already puts all the cash to work
            account.reinvest(day, prices, rate)
        equity.append(account.cash + sum(qty * prices[ticker] for ticker, qty in account.shares.items()))
        previous = day
    return {"equity": equity, "trades": account.trades, "commission": account.commission,
            "slippage": account.slippage, "deposit": account.deposit}


def _decide(account: _Account, data: LabData, day: date, prices: dict[str, Decimal], rate: Decimal,
            weight: Decimal) -> None:
    held = {ticker for ticker, qty in account.shares.items() if qty > 0}
    wanted = _wanted(account.config.strategy, data, day, held)
    total = account.cash + sum(account.shares[ticker] * prices[ticker] for ticker in held)
    rebalances = account.config.strategy == "rebalance"
    orders = []
    for ticker in sorted(held | wanted):
        current = account.shares.get(ticker, Decimal(0)) * prices[ticker]
        if ticker in held and ticker in wanted and not rebalances:
            continue  # already owned: trading it again would only pay commissions
        delta = (total * weight if ticker in wanted else Decimal(0)) - current
        if ticker in held and ticker in wanted and abs(delta) < total * REBALANCE_BAND:
            continue
        orders.append((delta, ticker))
    for delta, ticker in sorted(orders):  # sales first: they fund the purchases
        amount = abs(delta) if ticker in wanted else None
        account.trade("sell" if delta < 0 else "buy", ticker, day, amount, prices[ticker], rate)


def _metrics(run: dict[str, Any], capital: Decimal, days: list[date]) -> dict[str, Any]:
    equity = [capital, *run["equity"]]
    peak, drawdown = equity[0], Decimal(0)
    for value in equity:
        peak = max(peak, value)
        drawdown = min(drawdown, value / peak - 1)
    changes = [float(now / before) - 1 for before, now in zip(equity, equity[1:], strict=False)]
    years = max((days[-1] - days[0]).days, 1) / 365.25
    costs = run["commission"] + run["slippage"] + run["deposit"]
    growth = float(equity[-1] / capital)
    return {
        "final_cents": _cents(equity[-1]),
        "return_pct": _pct(growth - 1),
        # Annualizing a few months exaggerates them, so it needs a full year.
        "yearly_return_pct": _pct(growth ** (1 / years) - 1) if years >= 1 else None,
        "max_drawdown_pct": _pct(drawdown),
        "volatility_pct": _pct(pstdev(changes) * sqrt(len(days) / years)),
        "trades": len(run["trades"]),
        "commission_cents": _cents(run["commission"]),
        "slippage_cents": _cents(run["slippage"]),
        "deposit_cents": _cents(run["deposit"]),
        "costs_cents": _cents(costs),
        "costs_pct": _pct(costs / capital),
    }


def _halves(bot: list[Decimal], hold: list[Decimal], capital: Decimal, days: list[date]) -> list[dict[str, Any]]:
    """Bot against holding in each half: a rule that only worked once is probably luck."""
    middle = len(days) // 2
    spans = [(0, middle, capital, capital), (middle, len(days) - 1, bot[middle], hold[middle])]
    return [
        {"from": days[a].isoformat(), "to": days[b].isoformat(),
         "bot_pct": _pct(bot[b] / bot_base - 1), "hold_pct": _pct(hold[b] / hold_base - 1),
         "won": bot[b] / bot_base > hold[b] / hold_base}
        for a, b, bot_base, hold_base in spans
    ]


def run_lab(config: LabConfig, data: LabData, start: date) -> dict[str, Any]:
    """The bot, the same money held in the same tickers, and the bot at every other broker."""
    market = _market(list(data.prices))
    days = trading_days(config.strategy, data, start)
    bot = replay(config, data, days)
    hold = replay(replace(config, strategy="hold"), data, days)
    halves = _halves(bot["equity"], hold["equity"], config.capital, days)
    brokers = []
    for broker in BROKERS.values():
        if market in broker.markets:
            run = bot if broker.key == config.broker else replay(replace(config, broker=broker.key), data, days)
            metrics = _metrics(run, config.capital, days)
            brokers.append({"broker": broker.key, "label": broker.label,
                            **{key: metrics[key] for key in ("final_cents", "return_pct", "costs_cents")}})
    won = bot["equity"][-1] > hold["equity"][-1]
    return {
        "from": days[0].isoformat(), "to": days[-1].isoformat(), "market": market,
        "bot": _metrics(bot, config.capital, days), "hold": _metrics(hold, config.capital, days),
        "halves": halves, "brokers": brokers,
        "verdict": "consistent" if won and all(half["won"] for half in halves) else "mixed" if won else "lost",
        "series": [{"date": day.isoformat(), "bot_cents": _cents(a), "hold_cents": _cents(b)}
                   for day, a, b in zip(days, bot["equity"], hold["equity"], strict=True)],
        "recent_trades": bot["trades"][-20:][::-1],
    }
