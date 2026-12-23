"""Crisis drill: how many months the money lasts when income falls.

Pure integer-cent arithmetic, month by month. Cash is spent first; when it runs
out, investments are sold at their fallen value to cover the gap. No growth, no
interest, no taxes on the sales. Informational: a what-if, not a forecast.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from decimal import Decimal
from typing import Any

HORIZON_MONTHS = 24


def _keep(cents: int, drop_pct: int) -> int:
    return cents * (100 - drop_pct) // 100


def run_drill(
    *, cash_cents: int, investments_cents: int, income_cents: int, spending_cents: int, extra_expense_cents: int,
    income_drop_pct: int, months_without_income: int, market_drop_pct: int,
) -> dict[str, Any]:
    """The surprise expense and the market fall happen at once (month 0); income
    recovers fully after ``months_without_income``."""
    cash, invested = cash_cents - extra_expense_cents, _keep(investments_cents, market_drop_pct)
    sold = 0
    first_sale: int | None = None
    timeline = []
    for month in range(HORIZON_MONTHS + 1):
        if month:
            drop = income_drop_pct if month <= months_without_income else 0
            cash += _keep(income_cents, drop) - spending_cents
        if cash < 0 and invested > 0:
            sale = min(invested, -cash)
            cash, invested, sold = cash + sale, invested - sale, sold + sale
            first_sale = month if first_sale is None else first_sale
        timeline.append({"month": month, "cash_cents": max(cash, 0), "investments_cents": invested})
        if cash < 0:
            return {"timeline": timeline, "first_sale_month": first_sale, "sold_cents": sold, "runs_out_month": month}
    return {"timeline": timeline, "first_sale_month": first_sale, "sold_cents": sold, "runs_out_month": None}


def worst_fall(closes: Iterable[tuple[date, Decimal]]) -> dict[str, Any] | None:
    """The deepest fall from a previous peak in a price series."""
    peak: tuple[date, Decimal] | None = None
    worst: dict[str, Any] | None = None
    deepest = Decimal(0)
    since: date | None = None
    for day, close in closes:
        since = since or day
        if peak is None or close > peak[1]:
            peak = (day, close)
        fall = 1 - close / peak[1]
        if fall > deepest:
            deepest = fall
            worst = {"fall_pct": round(float(fall) * 100, 1), "peak_on": peak[0], "low_on": day, "since": since}
    return worst
