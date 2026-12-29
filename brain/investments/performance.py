"""Return of the real portfolio, and what the same money would be worth in an index.

Money-weighted return (XIRR) over the dated cash flows of the ledger in MXN:
purchases and fees go out; sales, dividends, distributions, interest and capital
returns come in net of withholding; today's value closes the account. The index
comparison puts the same amounts in and out on the same days.

Positions still open without a reliable value are left out with all their
flows, and so is anything that never had a purchase (interest on idle cash):
counting only one side of the money would distort the result.

Rates are floats; money stays in integer cents or ``Decimal``. Pure functions.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from brain.investments.market_value import price_mxn
from brain.investments.plan import SLEEVES, symbol_key
from brain.simulator.valuation import PriceSeries, currency_for

# Annualizing a few months exaggerates them, so shorter histories get no yearly rate.
MIN_DAYS_TO_ANNUALIZE = 365
OUTSIDE = "fuera"  # instruments the user owns that the plan does not mention
Flow = tuple[date, int]  # MXN cents from the user's point of view: negative = money put in


def _key(row: Mapping[str, Any]) -> tuple[str, str]:
    return str(row["account_id"]), str(row["symbol"]).upper()


def _flow(row: Mapping[str, Any]) -> int:
    amount, fee, withheld = row["amount_cents"], row["fee_cents"], row["tax_withheld_cents"]
    if row["kind"] == "buy":
        cents = -(amount + fee)
    elif row["kind"] == "fee":
        cents = -fee
    elif row["kind"] == "split":
        cents = 0
    else:
        cents = amount - fee - withheld
    return int((cents * Decimal(row["fx_rate_to_mxn"])).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def xirr(flows: Iterable[Flow]) -> float | None:
    """Yearly rate that makes the flows worth zero today; None when there is none."""
    rows = sorted(flows)
    if not rows or not any(cents < 0 for _, cents in rows) or not any(cents > 0 for _, cents in rows):
        return None
    start = rows[0][0]

    def value(rate: float) -> float:
        return sum(cents / (1 + rate) ** ((day - start).days / 365) for day, cents in rows)

    low, high = -0.9999, 100.0
    if value(low) * value(high) > 0:
        return None
    for _ in range(200):
        middle = (low + high) / 2
        if value(low) * value(middle) <= 0:
            high = middle
        else:
            low = middle
    return (low + high) / 2


def _index_value(flows: Iterable[Flow], ticker: str, closes: Mapping[str, PriceSeries], fx: PriceSeries, today: date
                 ) -> int | None:
    """MXN cents the same flows would be worth in the index, or None if a price is
    missing or the withdrawals would have emptied it."""
    units = Decimal(0)
    for day, cents in sorted(flows):
        price = price_mxn(ticker, closes.get(ticker, []), fx, day)
        if price is None:
            return None
        units -= Decimal(cents) / 100 / price[1]
        if units < 0:
            return None
    last = price_mxn(ticker, closes.get(ticker, []), fx, today)
    return int(units * last[1] * 100) if last else None


def portfolio_performance(
    operations: Iterable[Mapping[str, Any]], positions: Iterable[Mapping[str, Any]],
    closes: Mapping[str, PriceSeries], fx: PriceSeries, benchmarks: Iterable[str], *, today: date,
) -> dict[str, Any]:
    """``positions`` are the rows of ``value_positions``."""
    rows = [row for row in operations if row["trade_date"] <= today]
    open_positions = list(positions)
    unvalued = {_key(row) for row in open_positions if row["market"]["status"] != "valued"}
    bought = {_key(row) for row in rows if row["kind"] == "buy"}
    included = bought - unvalued
    flows = [(row["trade_date"], _flow(row)) for row in rows if _key(row) in included and row["kind"] != "split"]
    result: dict[str, Any] = {
        "since": None, "put_in_mxn_cents": 0, "gain_mxn_cents": None, "value_mxn_cents": None,
        "annual_return_pct": None, "benchmarks": [], "excluded_symbols": sorted({symbol for _, symbol in unvalued}),
    }
    if not flows:
        return result
    value = sum(row["market"]["value_mxn_cents"] for row in open_positions if _key(row) in included)
    since = min(day for day, _ in flows)
    yearly = (today - since).days >= MIN_DAYS_TO_ANNUALIZE

    def annual(final: int) -> float | None:
        rate = xirr([*flows, (today, final)]) if yearly else None
        return round(rate * 100, 2) if rate is not None else None

    comparison = []
    for ticker in benchmarks:
        final = _index_value(flows, ticker, closes, fx, today)
        comparison.append({
            "ticker": ticker, "value_mxn_cents": final,
            "difference_mxn_cents": value - final if final is not None else None,
            "annual_return_pct": annual(final) if final is not None else None,
        })
    return {
        **result, "since": since, "put_in_mxn_cents": -sum(cents for _, cents in flows if cents < 0),
        "value_mxn_cents": value, "gain_mxn_cents": value + sum(cents for _, cents in flows),
        "annual_return_pct": annual(value), "benchmarks": comparison,
    }


def performance_by_part(
    operations: Iterable[Mapping[str, Any]], positions: Iterable[Mapping[str, Any]],
    targets: Iterable[Mapping[str, Any]], closes: Mapping[str, PriceSeries], fx: PriceSeries,
    benchmarks: Iterable[str], *, today: date,
) -> list[dict[str, Any]]:
    """The same figures for each part of the saved plan, and apart for what is outside it:
    putting that in either part would credit or blame the plan for something it did not choose."""
    sleeves = {symbol_key(row["symbol"]): row["sleeve"] for row in targets}
    indexes = list(benchmarks)

    def split(rows: Iterable[Mapping[str, Any]]) -> dict[str, list[Mapping[str, Any]]]:
        groups: dict[str, list[Mapping[str, Any]]] = {key: [] for key in (*SLEEVES, OUTSIDE)}
        for row in rows:
            groups[sleeves.get(symbol_key(str(row["symbol"])), OUTSIDE)].append(row)
        return groups

    own_operations, own_positions = split(operations), split(positions)
    return [
        {"key": key, **portfolio_performance(own_operations[key], own_positions[key], closes, fx, indexes, today=today)}
        for key in (*SLEEVES, OUTSIDE)
        if key != OUTSIDE or any(row["kind"] == "buy" for row in own_operations[key])
    ]


def allocation(positions: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """Share of the valued portfolio by instrument type, currency and symbol."""
    valued = [row for row in positions if row["market"]["status"] == "valued"]
    total = sum(row["market"]["value_mxn_cents"] for row in valued)

    def split(label) -> list[dict[str, Any]]:
        groups: dict[str, int] = {}
        for row in valued:
            groups[label(row)] = groups.get(label(row), 0) + row["market"]["value_mxn_cents"]
        ordered = sorted(groups.items(), key=lambda item: (-item[1], item[0]))
        return [{"key": key, "value_mxn_cents": cents, "pct": round(cents / total * 100, 1)} for key, cents in ordered]

    def currency(row: Mapping[str, Any]) -> str:
        ticker = row["market"]["ticker"]
        return (currency_for(ticker) if ticker else "MXN") or "MXN"

    if total <= 0:
        return {"by_type": [], "by_currency": [], "by_symbol": []}
    return {
        "by_type": split(lambda row: row["instrument_type"]),
        "by_currency": split(currency),
        "by_symbol": split(lambda row: str(row["symbol"]).upper()),
    }
