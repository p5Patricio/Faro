"""Score the user's own investment decisions against the market.

Pure functions, no database. A decision is right when it beat its index over
the horizon: buying or holding needs the asset to do better than the index;
selling or avoiding needs it to do worse. USD assets are compared with the
S&P 500 and MXN assets with the IPC, so both sides share a currency.

The stored model signal of the same day is scored with the same rule, on the
same decisions, so both hit rates can be compared. Prices exclude dividends.
Informational only: a few decisions prove nothing about skill.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from brain.simulator.valuation import PriceSeries, currency_for

HORIZONS = (30, 90, 365)
MIN_DECISIONS = 10  # below this a hit rate is reported as "too few"
MAX_PRICE_GAP = timedelta(days=5)
MAX_SIGNAL_AGE = timedelta(days=7)
_LONG = {"buy": True, "hold": True, "sell": False, "avoid": False}


def benchmark_for(ticker: str) -> str | None:
    return {"USD": "^GSPC", "MXN": "^MXX"}.get(currency_for(ticker) or "")


def _close_near(series: PriceSeries, day: date) -> Decimal | None:
    """Last close on or before ``day``, unless it is too old to stand for that day."""
    found = next(((when, close) for when, close in reversed(series) if when <= day), None)
    return found[1] if found and found[1] > 0 and day - found[0] <= MAX_PRICE_GAP else None


def _change(series: PriceSeries, start: date, end: date) -> Decimal | None:
    first, last = _close_near(series, start), _close_near(series, end)
    return last / first - 1 if first is not None and last is not None else None


def _signal_on(signals: Iterable[tuple[date, str]], day: date) -> str | None:
    latest = max(((when, action) for when, action in signals if when <= day), default=None)
    return latest[1].upper() if latest and day - latest[0] <= MAX_SIGNAL_AGE else None


def _pct(value: Decimal) -> float:
    return round(float(value) * 100, 2)


def review(
    decision: Mapping[str, Any], closes: Mapping[str, PriceSeries], signals: Iterable[tuple[date, str]], today: date
) -> dict[str, Any]:
    """The model signal of the decision day and one result per horizon."""
    day, ticker = decision["decided_on"], decision["ticker"]
    index = benchmark_for(ticker) or ""
    model = _signal_on(signals, day)
    reviews = []
    for days in HORIZONS:
        due = day + timedelta(days=days)
        row: dict[str, Any] = {"days": days, "due_on": due, "status": "pending", "asset_pct": None, "index_pct": None,
                               "right": None, "model_right": None}
        if due <= today:
            asset, market = _change(closes.get(ticker, []), day, due), _change(closes.get(index, []), day, due)
            if asset is None or market is None:
                row["status"] = "no_price"
            else:
                excess = asset - market
                row.update(status="scored", asset_pct=_pct(asset), index_pct=_pct(market),
                           right=excess > 0 if _LONG[decision["action"]] else excess < 0)
                if model in ("BUY", "SELL"):
                    row["model_right"] = excess > 0 if model == "BUY" else excess < 0
        reviews.append(row)
    return {"benchmark": index, "model_signal": model, "reviews": reviews}


def scoreboard(reviewed: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Per horizon: the user's hit rate next to the confidence they declared, and
    the user against the model on the decisions where the model had an opinion."""
    rows = list(reviewed)
    board = []
    for position, days in enumerate(HORIZONS):
        scored = [(row, row["reviews"][position]) for row in rows if row["reviews"][position]["status"] == "scored"]
        shared = [result for _, result in scored if result["model_right"] is not None]
        count = len(scored)
        board.append({
            "days": days,
            "scored": count,
            "enough": count >= MIN_DECISIONS,
            "hit_pct": round(sum(result["right"] for _, result in scored) / count * 100, 1) if count else None,
            "confidence_pct": round(sum(row["confidence_pct"] for row, _ in scored) / count, 1) if count else None,
            "versus_model": {
                "decisions": len(shared),
                "user_hits": sum(result["right"] for result in shared),
                "model_hits": sum(result["model_right"] for result in shared),
            },
        })
    return board
