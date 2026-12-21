"""Forward range for a simulated portfolio from its own past (informational only).

The current mix is held fixed and its value is replayed forward by drawing
blocks of consecutive real daily returns (in MXN) from the shared price
history. Percentiles 10/50/90 of those paths give a *possible range*, not a
forecast: the past does not guarantee the future, and new contributions,
rebalancing, dividends and taxes are left out.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

import numpy as np

from brain.simulator.valuation import PriceSeries, close_on, currency_for

TRADING_DAYS_PER_YEAR = 252
TRADING_DAYS_PER_MONTH = 21
BLOCK_DAYS = 20  # keeps a month's worth of real sequencing (streaks, volatility clusters)
MIN_HISTORY_DAYS = 500  # about two years of returns
PATHS = 2000
SEED = 20261221  # fixed so the same portfolio always shows the same range


def mix_returns(
    positions: list[dict[str, Any]], prices: dict[str, PriceSeries], fx: PriceSeries
) -> tuple[np.ndarray, date | None]:
    """Daily MXN returns of the current mix on the days every holding traded.

    Weights are each position's share of today's value; each day uses the
    close (and the USD/MXN rate) on or before that day.
    """
    total = sum(p["value_cents"] for p in positions)
    if total <= 0:
        return np.array([]), None
    weights = {p["ticker"]: p["value_cents"] / total for p in positions}
    common = set.intersection(*(set(day for day, _ in prices.get(t, [])) for t in weights))
    days = sorted(common)

    def mxn(ticker: str, day: date) -> Decimal | None:
        close = close_on(prices[ticker], day)
        if close is None or currency_for(ticker) == "MXN":
            return close
        rate = close_on(fx, day)
        return close * rate if rate is not None else None

    levels = []
    kept = []
    for day in days:
        values = [mxn(ticker, day) for ticker in weights]
        if all(value is not None and value > 0 for value in values):
            levels.append([float(value) for value in values])  # type: ignore[arg-type]
            kept.append(day)
    if len(levels) < 2:
        return np.array([]), None
    matrix = np.array(levels)
    daily = matrix[1:] / matrix[:-1] - 1
    return daily @ np.array(list(weights.values())), kept[0]


def project(returns: np.ndarray, value_cents: int, years: int) -> list[dict[str, int]]:
    """Monthly p10/p50/p90 values (cents) from a block bootstrap of ``returns``."""
    rng = np.random.default_rng(SEED)
    horizon = years * TRADING_DAYS_PER_YEAR
    blocks = -(-horizon // BLOCK_DAYS)
    starts = rng.integers(0, len(returns) - BLOCK_DAYS + 1, size=(PATHS, blocks))
    index = (starts[:, :, None] + np.arange(BLOCK_DAYS)).reshape(PATHS, -1)[:, :horizon]
    growth = np.cumprod(1 + returns[index], axis=1)
    points = [{"month": 0, "p10": value_cents, "p50": value_cents, "p90": value_cents}]
    for month in range(1, years * 12 + 1):
        column = growth[:, min(month * TRADING_DAYS_PER_MONTH, horizon) - 1] * value_cents
        p10, p50, p90 = np.percentile(column, [10, 50, 90])
        points.append({"month": month, "p10": round(p10), "p50": round(p50), "p90": round(p90)})
    return points
