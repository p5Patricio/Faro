"""Which stored predictions are worth showing, and which lost their license.

Shared by the home dashboard and the daily AI analysis, so both always see the
same list. Pure functions: rows in, dictionaries out.

License: every ticker is judged by its own past BUY/SELL calls against buying
the S&P 500 for the same days. A BUY earns ``outcome - index``; a SELL earns
the opposite. When the average is zero or less over enough calls, the ticker
stops being shown until its record recovers.

Predictions are daily but each one looks about a week ahead, so consecutive
calls share most of their outcome. Only calls at least ``SPACING`` apart count.
Five calls prove little statistically; the threshold is low on purpose, because
hiding a signal costs nothing and trusting a bad one does.
"""

from __future__ import annotations

from bisect import bisect_right
from collections.abc import Iterable, Mapping, Sequence
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any

BENCHMARK = "^GSPC"
LICENSE_WINDOW = timedelta(days=180)
SPACING = timedelta(days=7)
MIN_CALLS = 5

ACTIVE, TRIAL, REVOKED = "active", "trial", "revoked"

PriceSeries = Sequence[tuple[date, Decimal]]


def decimal_or_none(raw: str | None) -> Decimal | None:
    return Decimal(raw) if raw is not None else None


def _action(row: Mapping[str, Any]) -> str:
    return str(row["action"]).strip().upper()


def _confidence(row: Mapping[str, Any]) -> Decimal:
    return decimal_or_none(row.get("confidence")) or Decimal(0)


def signed_strength(row: Mapping[str, Any]) -> Decimal:
    """Confidence with the sign of the call; ``expected_return`` is only a
    tie-breaker elsewhere because inference stores it as null."""
    return {"BUY": _confidence(row), "SELL": -_confidence(row)}.get(_action(row), Decimal(0))


def format_signal(row: Mapping[str, Any], license_: Mapping[str, Any] | None = None) -> dict[str, Any]:
    confidence = decimal_or_none(row.get("confidence"))
    expected = decimal_or_none(row.get("expected_return"))
    predicted_at = row.get("predicted_at")
    return {
        "ticker": row["ticker"],
        "name": row.get("name") or row["ticker"],
        "asset_class": (row.get("asset_class") or "unknown").lower(),
        "signal": _action(row),
        "confidence": float(confidence) if confidence is not None else None,
        "expected_return": float(expected) if expected is not None else None,
        "predicted_at": predicted_at.isoformat() if isinstance(predicted_at, datetime) else None,
        "license": license_["status"] if license_ else TRIAL,
    }


def _index_return(closes: PriceSeries, start: date, end: date) -> Decimal | None:
    days = [day for day, _ in closes]
    first, last = bisect_right(days, start) - 1, bisect_right(days, end) - 1
    # The index must have traded close to both dates; a stale close is not a benchmark.
    if first < 0 or end - days[last] > timedelta(days=4) or start - days[first] > timedelta(days=4):
        return None
    return closes[last][1] / closes[first][1] - 1 if closes[first][1] > 0 else None


def evaluate_licenses(calls: Iterable[Mapping[str, Any]], index_closes: PriceSeries) -> dict[str, dict[str, Any]]:
    """``calls`` are evaluated BUY/SELL predictions: ticker, action, day,
    exit_day and outcome_return (fraction, always the long side)."""
    excess: dict[str, list[Decimal]] = {}
    last_day: dict[str, date] = {}
    for call in sorted(calls, key=lambda row: (row["ticker"], row["day"])):
        ticker = call["ticker"]
        if ticker in last_day and call["day"] - last_day[ticker] < SPACING:
            continue
        index = _index_return(index_closes, call["day"], call["exit_day"])
        if index is None:
            continue
        last_day[ticker] = call["day"]
        difference = Decimal(str(call["outcome_return"])) - index
        excess.setdefault(ticker, []).append(difference if _action(call) == "BUY" else -difference)

    licenses = {}
    for ticker, values in excess.items():
        mean = sum(values, Decimal(0)) / len(values)
        status = TRIAL if len(values) < MIN_CALLS else ACTIVE if mean > 0 else REVOKED
        licenses[ticker] = {
            "ticker": ticker, "status": status, "calls": len(values), "mean_excess_pct": round(float(mean) * 100, 2),
        }
    return licenses


def select_signals(
    rows: Iterable[Mapping[str, Any]], licenses: Mapping[str, Mapping[str, Any]], *, limit: int
) -> dict[str, list[dict[str, Any]]]:
    """Strongest BUY (``promising``) and SELL (``discard``) calls plus every
    crypto, without the tickers whose license is revoked; those go to ``revoked``."""
    shown, revoked = [], []
    for row in rows:
        license_ = licenses.get(row["ticker"])
        if license_ and license_["status"] == REVOKED and _action(row) != "HOLD":
            revoked.append({**license_, "name": row.get("name") or row["ticker"]})
        else:
            shown.append(row)

    def is_crypto(row: Mapping[str, Any]) -> bool:
        return (row.get("asset_class") or "").strip().lower() == "crypto"

    def expected(row: Mapping[str, Any], default: str) -> Decimal:
        return decimal_or_none(row.get("expected_return")) or Decimal(default)

    stocks = [row for row in shown if not is_crypto(row)]
    buys = sorted(
        (row for row in stocks if _action(row) == "BUY"),
        key=lambda row: (-_confidence(row), -expected(row, "-Infinity"), row["ticker"]),
    )
    sells = sorted(
        (row for row in stocks if _action(row) == "SELL"),
        key=lambda row: (-_confidence(row), expected(row, "Infinity"), row["ticker"]),
    )
    crypto = sorted((row for row in shown if is_crypto(row)), key=lambda row: (-signed_strength(row), row["ticker"]))

    def formatted(selected: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
        return [format_signal(row, licenses.get(row["ticker"])) for row in selected]

    return {
        "promising": formatted(buys[:limit]),
        "discard": formatted(sells[:limit]),
        "crypto": formatted(crypto),
        "revoked": sorted(revoked, key=lambda row: row["mean_excess_pct"]),
    }
