"""Market value and unrealized gain of the real investment positions.

Pure functions, no database. A position is worth its quantity times the last
close, converted to MXN with the last ``MXN=X`` close. SIC listings are valued
with their US price, so the figure can differ slightly from the broker's. Without
a market price (funds, debt) the newest price typed by the user is used.

Stored closes are always restated for splits, while the ledger keeps the price
actually paid. Comparing both on the purchase date reveals a split that was
never recorded (paid 4x the restated close = a 4:1 split). Such a position is
reported, not valued: its old quantity at the new price would look like a loss.

Informational only: gains are before taxes and exclude dividends.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from brain.simulator.valuation import PriceSeries, close_on, currency_for, format_quantity

MAX_PRICE_AGE = timedelta(days=10)
# Funds report monthly or quarterly, so a typed price lasts longer than a market close.
MAX_MANUAL_PRICE_AGE = timedelta(days=100)
SPLIT_TOLERANCE = Decimal("0.05")
# Beyond this the stored price is not credible as the price of what was bought.
MIN_PAID_RATIO, MAX_PAID_RATIO = Decimal("0.7"), Decimal("1.4")
_SPLITS = tuple(Decimal(factor) for factor in ("1.5", "2", "3", "4", "5", "6", "7", "8", "10", "15", "20", "25", "50"))
SPLIT_FACTORS = (*_SPLITS, *(1 / factor for factor in _SPLITS))


def ticker_candidates(symbol: str, instrument_type: str) -> tuple[str, ...]:
    """Price tickers for a ledger symbol, best first; empty when the instrument
    has no public price feed (funds, debt)."""
    name = symbol.upper().removesuffix("*").strip()
    local = name if name.endswith(".MX") else f"{name.replace(' ', '')}.MX"
    foreign = name.replace(" ", "-")
    if instrument_type in ("accion_mx", "fibra"):
        return (local,)
    if instrument_type == "accion_sic":
        return (foreign,)
    if instrument_type == "etf":
        return (local,) if name.endswith(".MX") else (foreign, local)
    if instrument_type == "cripto":
        return (name if name.endswith("-USD") else f"{name}-USD",)
    return ()


def price_mxn(ticker: str, series: PriceSeries, fx: PriceSeries, day: date) -> tuple[date, Decimal] | None:
    """(date, close in MXN) for ``day``, or None if the close or the rate is missing or old."""
    legs = [series] if currency_for(ticker) == "MXN" else [series, fx]
    price = Decimal(1)
    dates = []
    for leg in legs:
        close = close_on(leg, day)
        if close is None:
            return None
        price *= close
        dates.append(max(when for when, _ in leg if when <= day))
    oldest = min(dates)
    return (oldest, price) if day - oldest <= MAX_PRICE_AGE and price > 0 else None


def _paid_ratios(
    operations: list[Mapping[str, Any]], ticker: str, series: PriceSeries, fx: PriceSeries
) -> Iterable[Decimal]:
    """Price paid / restated close for each purchase, after applying the splits already recorded."""
    for index, buy in enumerate(operations):
        if buy["kind"] != "buy" or not buy.get("amount_cents") or not buy.get("quantity"):
            continue
        market = price_mxn(ticker, series, fx, buy["trade_date"])
        if market is None:
            continue
        paid = Decimal(buy["amount_cents"]) / 100 * Decimal(buy["fx_rate_to_mxn"]) / Decimal(buy["quantity"])
        for other in operations[index + 1:]:
            if other["kind"] == "split":
                paid /= Decimal(other["quantity"])
        yield paid / market[1]


def current_price(
    symbol: str, instrument_type: str, closes: Mapping[str, PriceSeries], fx: PriceSeries,
    manual: Mapping[str, PriceSeries], today: date,
) -> tuple[str | None, date, Decimal] | None:
    """(ticker, day, price in MXN) from the market or, without one, from the newest
    price typed by the user. Then ``ticker`` is None, which tells them apart."""
    ticker = next((name for name in ticker_candidates(symbol, instrument_type) if closes.get(name)), None)
    price = price_mxn(ticker, closes[ticker], fx, today) if ticker else None
    if price is not None:
        return ticker, *price
    typed = [row for row in manual.get(symbol.upper(), []) if row[0] <= today]
    if not typed or today - typed[-1][0] > MAX_MANUAL_PRICE_AGE:
        return None
    return None, *typed[-1]


def _pct(gain: int, cost: int) -> float | None:
    return round(gain / cost * 100, 2) if cost > 0 else None


def _market(
    position: Mapping[str, Any], operations: list[Mapping[str, Any]], closes: Mapping[str, PriceSeries],
    fx: PriceSeries, manual: Mapping[str, PriceSeries], today: date,
) -> dict[str, Any]:
    result: dict[str, Any] = {
        "status": "no_price", "ticker": None, "price_date": None, "value_mxn_cents": None,
        "gain_mxn_cents": None, "gain_pct": None, "suggested_split_factor": None,
    }
    quote = current_price(str(position["symbol"]), position["instrument_type"], closes, fx, manual, today)
    if quote is None:
        return result
    ticker, day, price = quote
    result.update(ticker=ticker, price_date=day.isoformat())
    if ticker is None:
        return _valued(result, position, price)
    for ratio in _paid_ratios(operations, ticker, closes[ticker], fx):
        if MIN_PAID_RATIO <= ratio <= MAX_PAID_RATIO:
            continue
        factor = min(SPLIT_FACTORS, key=lambda option: abs(ratio / option - 1))
        if abs(ratio / factor - 1) > SPLIT_TOLERANCE:
            return {**result, "status": "price_mismatch"}
        suggested = format_quantity(factor.quantize(Decimal("0.0000000001")))
        return {**result, "status": "split_pending", "suggested_split_factor": suggested}
    return _valued(result, position, price)


def _valued(result: dict[str, Any], position: Mapping[str, Any], price: Decimal) -> dict[str, Any]:
    value = int((Decimal(position["quantity"]) * price * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    cost = position["cost_basis_mxn_cents"]
    return {**result, "status": "valued", "value_mxn_cents": value, "gain_mxn_cents": value - cost,
            "gain_pct": _pct(value - cost, cost)}


def value_positions(
    positions: Iterable[Mapping[str, Any]], operations: Iterable[Mapping[str, Any]],
    closes: Mapping[str, PriceSeries], fx: PriceSeries, *, today: date,
    manual: Mapping[str, PriceSeries] | None = None,
) -> dict[str, Any]:
    """Add ``market`` to each ledger position and total the ones that could be
    valued. ``operations`` come in ledger replay order; ``manual`` holds the
    prices in MXN typed by the user, by symbol; the total compares
    value with the cost of those same positions only."""
    by_position: dict[tuple[str, str], list[Mapping[str, Any]]] = {}
    for row in sorted(operations, key=lambda row: row["trade_date"]):
        by_position.setdefault((str(row["account_id"]), str(row["symbol"]).upper()), []).append(row)
    rows = []
    for row in positions:
        history = by_position.get((row["account_id"], row["symbol"]), [])
        rows.append({**row, "market": _market(row, history, closes, fx, manual or {}, today)})
    valued = [row for row in rows if row["market"]["status"] == "valued"]
    valuation = None
    if rows:
        value = sum(row["market"]["value_mxn_cents"] for row in valued)
        cost = sum(row["cost_basis_mxn_cents"] for row in valued)
        valuation = {
            "value_mxn_cents": value if valued else None,
            "cost_mxn_cents": cost,
            "gain_mxn_cents": value - cost if valued else None,
            "gain_pct": _pct(value - cost, cost),
            "as_of": min((row["market"]["price_date"] for row in valued), default=None),
            "valued_count": len(valued),
            "total_count": len(rows),
        }
    return {"positions": rows, "valuation": valuation}
