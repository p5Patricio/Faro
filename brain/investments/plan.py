"""The user's target mix against what they hold, and how to split new money.

Pure functions, no database. New money only buys: nothing is ever sold to reach
the mix, because a sale can create a tax. Each purchase is proportional to how far
the instrument is behind its target, in whole units except crypto, and the chosen
broker's commission is paid out of the same amount.

The percentages are over the instruments of the plan; other holdings are listed
apart. Faro only does the arithmetic: the user writes the mix.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from decimal import ROUND_CEILING, ROUND_DOWN, Decimal
from typing import Any

from brain.simulator.valuation import format_quantity
from brain.trading_costs import BROKERS, deposit_cost, market_for, order_cost

Quote = tuple[str | None, date, Decimal]  # (ticker or None when typed by the user, day, price in MXN)

SLEEVES = ("indizada", "patrimonial")
COMPANY_TYPES = ("accion_mx", "accion_sic")
# Only funds known to follow exactly the same index: holding two adds no diversification.
SAME_INDEX = {
    "S&P 500": ("IVV", "SPY", "SPYM", "SPLG", "VOO"),
    "Nasdaq 100": ("QQQ", "QQQM"),
}
_CRYPTO_STEP = Decimal("0.00000001")


def symbol_key(symbol: str) -> str:
    """Brokers write the same BMV listing as "ACME" and "ACME *"."""
    return symbol.upper().strip().removesuffix("*").strip()


def _pct(part: Decimal | int, total: Decimal | int) -> float | None:
    return round(float(Decimal(part) / Decimal(total) * 100), 1) if total > 0 else None


def _ceil_cents(mxn: Decimal) -> int:
    return int((mxn * 100).to_integral_value(rounding=ROUND_CEILING))


def _split(
    targets: Sequence[Mapping[str, Any]], values: Mapping[str, int], quotes: Mapping[str, Quote], budget: int
) -> dict[str, tuple[Decimal | None, int]]:
    """(units, cents) to buy of each symbol; units are None without a price."""
    total = sum(values.values()) + budget
    gaps = {
        row["symbol"]: max(Decimal(0), row["target_pct"] / 100 * total - values[row["symbol"]]) for row in targets
    }
    behind = sum(gaps.values())
    buys: dict[str, tuple[Decimal | None, int]] = {}
    whole: dict[str, Decimal] = {}
    for row in targets:
        symbol = row["symbol"]
        cents = int(budget * gaps[symbol] / behind) if behind else 0
        if symbol not in quotes:
            buys[symbol] = (None, cents)
            continue
        price = quotes[symbol][2]
        if row["instrument_type"] == "cripto":
            buys[symbol] = ((Decimal(cents) / 100 / price).quantize(_CRYPTO_STEP, rounding=ROUND_DOWN), cents)
            continue
        whole[symbol] = price
        units = Decimal(int(Decimal(cents) / 100 / price))
        buys[symbol] = (units, _ceil_cents(units * price))
    # Rounding down leaves money over: buy one more unit where it brings the mix closer.
    while True:
        left = budget - sum(cents for _, cents in buys.values())
        options = [
            symbol for symbol, price in whole.items()
            if _ceil_cents(price) <= left and price * 100 < 2 * (gaps[symbol] - buys[symbol][1])
        ]
        if not options:
            return buys
        symbol = max(options, key=lambda name: gaps[name] - buys[name][1])
        units = (buys[symbol][0] or Decimal(0)) + 1
        cents = _ceil_cents(units * whole[symbol])
        if cents - buys[symbol][1] > left:
            return buys
        buys[symbol] = (units, cents)


def _cost(
    broker: str, buys: Mapping[str, tuple[Decimal | None, int]], quotes: Mapping[str, Quote], fx: Decimal | None
) -> tuple[int, list[str]]:
    """Commission in MXN cents, and the purchases this broker's rates do not cover."""
    cost, dollars, missing = Decimal(0), Decimal(0), []
    for symbol, (_, cents) in buys.items():
        if cents <= 0:
            continue
        ticker = quotes[symbol][0] if symbol in quotes else None
        market = market_for(ticker) if ticker else None
        rate = Decimal(1) if market == "mx" else fx
        if market is None or rate is None or market not in BROKERS[broker].markets:
            missing.append(symbol)
            continue
        notional = Decimal(cents) / 100 / rate
        cost += order_cost(broker, market, "buy", notional, quotes[symbol][2] / rate) * rate
        dollars += notional if market == "us" else 0
    if fx is not None:
        cost += deposit_cost(broker, "us", dollars) * fx
    return _ceil_cents(cost), missing


def plan_status(
    targets: Iterable[Mapping[str, Any]], positions: Iterable[Mapping[str, Any]], quotes: Mapping[str, Quote], *,
    amount_cents: int, broker: str, company_limit_pct: Decimal | None, fx: Decimal | None,
) -> dict[str, Any]:
    """Target against reality and the purchases for ``amount_cents``. ``positions`` carry
    ``market`` from ``value_positions``; ``quotes`` are keyed by ``symbol_key``."""
    mix = [{**row, "symbol": symbol_key(row["symbol"])} for row in targets]
    planned = {row["symbol"] for row in mix}
    held: dict[str, int] = {}
    companies: dict[str, int] = {}
    unknown: set[str] = set()
    for row in positions:
        symbol, value = symbol_key(row["symbol"]), row["market"]["value_mxn_cents"]
        if row["market"]["status"] != "valued":
            unknown.add(symbol)
            continue
        held[symbol] = held.get(symbol, 0) + value
        if row["instrument_type"] in COMPANY_TYPES:
            companies[symbol] = companies.get(symbol, 0) + value

    values = {row["symbol"]: held.get(row["symbol"], 0) for row in mix}
    blocked = sorted(unknown & planned)
    buys: dict[str, tuple[Decimal | None, int]] = {}
    fee = 0
    if not blocked:
        budget = amount_cents
        while True:
            buys = _split(mix, values, quotes, budget)
            fee = _cost(broker, buys, quotes, fx)[0]
            excess = sum(cents for _, cents in buys.values()) + fee - amount_cents
            if excess <= 0:
                break
            budget = max(0, budget - excess)
    spent = sum(cents for _, cents in buys.values())
    total = sum(values.values())

    rows = []
    for row in mix:
        symbol = row["symbol"]
        units, cents = buys.get(symbol, (None, None))
        quote = quotes.get(symbol)
        rows.append({
            **row, "target_pct": float(row["target_pct"]),
            "value_mxn_cents": None if symbol in unknown else values[symbol],
            "current_pct": None if blocked else _pct(values[symbol], total),
            "after_pct": None if cents is None else _pct(values[symbol] + cents, total + spent),
            "price_mxn": format_quantity(quote[2]) if quote else None,
            "price_date": quote[1].isoformat() if quote else None,
            "units": None if units is None else format_quantity(units), "buy_mxn_cents": cents,
        })
    everything = sum(held.values())
    present = planned | set(held) | unknown
    return {
        "amount_cents": amount_cents,
        "rows": rows,
        "sleeves": [
            {"key": sleeve, "target_pct": float(sum(row["target_pct"] for row in mix if row["sleeve"] == sleeve)),
             "current_pct": None if blocked else _pct(
                 sum(values[row["symbol"]] for row in mix if row["sleeve"] == sleeve), total)}
            for sleeve in SLEEVES
        ],
        "fee_mxn_cents": fee,
        "leftover_mxn_cents": None if blocked else amount_cents - spent - fee,
        "broker_costs": [
            {"key": key, "label": BROKERS[key].label, "cost_mxn_cents": cost, "missing_symbols": missing}
            for key in BROKERS for cost, missing in [_cost(key, buys, quotes, fx)]
            if len(missing) < sum(cents > 0 for _, cents in buys.values())
        ],
        "unknown_symbols": blocked,
        "outside": [
            {"symbol": symbol, "value_mxn_cents": held.get(symbol) if symbol not in unknown else None}
            for symbol in sorted((set(held) | unknown) - planned)
        ],
        "heavy_companies": [
            {"symbol": symbol, "pct": _pct(value, everything)}
            for symbol, value in sorted(companies.items(), key=lambda item: -item[1])
            if company_limit_pct is not None and Decimal(value) / everything * 100 > company_limit_pct
        ] if everything else [],
        "same_index": [
            {"index": index, "symbols": found}
            for index, funds in SAME_INDEX.items() if len(found := sorted(present & set(funds))) > 1
        ],
    }
