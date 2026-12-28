"""Invest right away or little by little, replayed over every stored start date.

Pure functions, no database. Two situations that look alike and are not:

- ``lump``: the whole amount is available on day one. ``now`` buys everything that day;
  ``wait`` buys one equal part each month while the rest stays in cash.
- ``income``: the money arrives month by month. ``now`` buys as it arrives; ``wait``
  saves it and buys everything with the last contribution.

Both options put in the same money on the same dates and are valued ``months`` months after
the start, when both are fully invested. Every trading day with a complete window behind it is a
start, so nobody picks a convenient date.

Dividends are reinvested before taxes, fractions can be bought, and each purchase pays the
broker's commission plus the currency conversion. Money is ``Decimal`` MXN and integer cents in
the output; floats are used only for the ratios behind the worst fall.
"""

from __future__ import annotations

from bisect import bisect_left
from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from functools import lru_cache
from statistics import median
from typing import Any

import numpy as np

from brain.simulator.valuation import PriceSeries, _cents, close_on
from brain.trading_costs import BROKERS, deposit_cost, market_for, order_cost

SCENARIOS = ("lump", "income")
MIN_STARTS = 60


class DosingError(ValueError):
    """A comparison that cannot be done; the message is shown to the user."""


@dataclass(frozen=True)
class DosingConfig:
    ticker: str
    scenario: str  # one of SCENARIOS
    amount: Decimal  # MXN: the whole amount in "lump", each month's contribution in "income"
    months: int
    cash_yield: Decimal  # yearly fraction earned by the cash that waits
    broker: str


@dataclass(frozen=True)
class _Part:
    amount: Decimal
    arrives: int  # month in which the money is available
    buys: int  # month in which it is invested


@dataclass(frozen=True)
class _Market:
    key: str
    days: list[date]
    prices: list[Decimal]  # close in MXN
    rates: list[Decimal]  # MXN per unit of the trading currency
    levels: list[Decimal]  # price of one unit that reinvests its dividends, in MXN
    ratios: np.ndarray  # ``levels`` as floats
    ordinals: np.ndarray  # ``days`` as day numbers


def add_months(day: date, months: int) -> date:
    """Same day ``months`` later, or the last day of a shorter month."""
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    return date(year, month + 1, min(day.day, monthrange(year, month + 1)[1]))


@lru_cache(maxsize=4096)
def _growth(cash_yield: Decimal, days: int) -> Decimal:
    return (1 + cash_yield) ** (Decimal(days) / 365)


def _parts(config: DosingConfig) -> tuple[list[_Part], list[_Part]]:
    months = range(config.months)
    if config.scenario == "lump":
        return ([_Part(config.amount, 0, 0)],
                [_Part(config.amount / config.months, 0, month) for month in months])
    return ([_Part(config.amount, month, month) for month in months],
            [_Part(config.amount, month, config.months - 1) for month in months])


def _market(config: DosingConfig, closes: PriceSeries, dividends: PriceSeries, fx: PriceSeries) -> _Market:
    key = market_for(config.ticker)
    if key is None:
        raise DosingError("Usa un activo de EE. UU., de la BMV (.MX) o cripto (-USD); un índice no se puede comprar.")
    if key not in BROKERS[config.broker].markets:
        raise DosingError(f"{BROKERS[config.broker].label} no opera ese mercado.")
    days: list[date] = []
    prices: list[Decimal] = []
    rates: list[Decimal] = []
    levels: list[Decimal] = []
    units, cursor = Decimal(1), 0
    for day, close in closes:
        rate = Decimal(1) if key == "mx" else close_on(fx, day)
        if rate is None:
            continue  # before the first stored exchange rate
        while cursor < len(dividends) and dividends[cursor][0] <= day:
            if days and dividends[cursor][0] > days[-1]:
                units *= 1 + dividends[cursor][1] / close
            cursor += 1
        days.append(day)
        prices.append(close * rate)
        rates.append(rate)
        levels.append(close * rate * units)
    return _Market(key, days, prices, rates, levels, np.array([float(level) for level in levels]),
                   np.array([day.toordinal() for day in days]))


def _replay(parts: list[_Part], marks: list[int], market: _Market, config: DosingConfig) -> tuple[Decimal, float]:
    """Final value and the lowest point against the money put in. ``marks[k]`` is the
    trading day of month ``k``; the last one is the valuation day."""
    first, last = marks[0], marks[-1]
    value, put = np.zeros(last - first + 1), np.zeros(last - first + 1)
    orders: dict[int, list[_Part]] = defaultdict(list)
    for part in parts:
        orders[part.buys].append(part)
    units = Decimal(0)
    for month, group in orders.items():
        at, budget = marks[month], Decimal(0)
        for part in group:
            arrives = marks[part.arrives]
            put[arrives - first:] += float(part.amount)
            waited = market.ordinals[arrives:at] - market.ordinals[arrives]
            value[arrives - first:at - first] += float(part.amount) * float(1 + config.cash_yield) ** (waited / 365)
            budget += part.amount * _growth(config.cash_yield, (market.days[at] - market.days[arrives]).days)
        rate = market.rates[at]
        cost = rate * (order_cost(config.broker, market.key, "buy", budget / rate, market.prices[at] / rate)
                       + deposit_cost(config.broker, market.key, budget / rate))
        if cost >= budget:
            raise DosingError("La comisión se comería toda la compra: usa un monto mayor o menos meses.")
        bought = (budget - cost) / market.levels[at]
        units += bought
        value[at - first:] += float(bought) * market.ratios[at:last + 1]
    return units * market.levels[last], float(np.min(value / put)) - 1


def _windows(days: list[date], months: int) -> list[list[int]]:
    """For each possible start, the trading day of every month until the valuation day."""
    out = []
    for start, day in enumerate(days):
        marks = [start, *(bisect_left(days, add_months(day, month)) for month in range(1, months + 1))]
        if marks[-1] >= len(days):
            break
        out.append(marks)
    return out


def _summary(finals: list[int], falls: list[float], margins: list[int], starts: list[date]) -> dict[str, Any]:
    worst = min(range(len(falls)), key=falls.__getitem__)
    return {
        "wins": len(margins),
        "margin_cents": round(median(margins)) if margins else None,  # typical advantage when it won
        "final_cents": round(median(finals)),
        "worst_fall_pct": round(falls[worst] * 100, 2),
        "worst_fall_start": starts[worst].isoformat(),
    }


def compare(config: DosingConfig, closes: PriceSeries, dividends: PriceSeries, fx: PriceSeries) -> dict[str, Any]:
    """Buying as soon as the money is there against waiting, over every start date."""
    market = _market(config, closes, dividends, fx)
    windows = _windows(market.days, config.months)
    if len(windows) < MIN_STARTS:
        raise DosingError(f"No hay suficientes precios guardados de {config.ticker} para {config.months} meses: "
                          f"hacen falta {MIN_STARTS} fechas de inicio y hay {len(windows)}.")
    now, wait = ([_replay(parts, marks, market, config) for marks in windows] for parts in _parts(config))
    now_cents, wait_cents = [_cents(value) for value, _ in now], [_cents(value) for value, _ in wait]
    gaps = [a - b for a, b in zip(now_cents, wait_cents, strict=True)]
    starts = [market.days[marks[0]] for marks in windows]
    contributed = config.amount * (config.months if config.scenario == "income" else 1)
    first, last = starts[0], market.days[windows[-1][-1]]
    calendar_months = (last.year - first.year) * 12 + last.month - first.month - (last.day < first.day)
    difference = median(gaps)
    return {
        "ticker": config.ticker, "scenario": config.scenario, "months": config.months,
        "from": first.isoformat(), "to": last.isoformat(), "starts": len(windows),
        # Neighbouring starts share almost all their prices; this is how many windows do not overlap.
        "separate_periods": max(1, calendar_months // config.months),
        "contributed_cents": _cents(contributed),
        "now": _summary(now_cents, [fall for _, fall in now], [gap for gap in gaps if gap > 0], starts),
        "wait": _summary(wait_cents, [fall for _, fall in wait], [-gap for gap in gaps if gap < 0], starts),
        "ties": gaps.count(0),
        "difference_cents": round(difference),  # typical (median) advantage of ``now``; negative when it lost
        "difference_pct": round(float(Decimal(difference) / _cents(contributed)) * 100, 2),
    }
