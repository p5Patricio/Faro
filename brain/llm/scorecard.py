"""Score the daily AI analyses against what prices did afterwards (informational).

Each stored ``daily_analysis`` names tickers it found *promising* or worth
*discarding*. After ``horizon`` trading days of that ticker we check the
direction and the excess over the S&P 500:

- entry: the close of the first trading day on or after the analysis date
  (the analysis is written before the open, so that close was reachable);
- exit: the close ``horizon`` trading days later in the ticker's own calendar;
- a promising call is a hit when the price rose; a discard call when it fell.

Nothing is stored: the score is recomputed from ``llm_outputs`` and ``prices``.
"""

from __future__ import annotations

from bisect import bisect_left
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

PriceSeries = list[tuple[date, Decimal]]  # ascending by date
BENCHMARK = "^GSPC"
DEFAULT_HORIZON = 5  # trading days, the same horizon as the price model


def forward_return(series: PriceSeries, start: date, horizon: int) -> tuple[date, float] | None:
    """(exit date, % return) from the first close on/after ``start`` to ``horizon`` closes later."""
    days = [day for day, _ in series]
    entry = bisect_left(days, start)
    exit_index = entry + horizon
    if entry >= len(series) or exit_index >= len(series) or series[entry][1] <= 0:
        return None
    return series[exit_index][0], float(series[exit_index][1] / series[entry][1] - 1) * 100


def _benchmark_return(series: PriceSeries, start: date, end: date) -> float | None:
    days = [day for day, _ in series]
    first, last = bisect_left(days, start), bisect_left(days, end)
    if first >= len(series) or last >= len(series) or series[first][1] <= 0:
        return None
    return float(series[last][1] / series[first][1] - 1) * 100


def _summary(calls: list[dict[str, Any]]) -> dict[str, Any]:
    scored = [call for call in calls if call["hit"] is not None]
    if not scored:
        return {"evaluated": 0, "hits": 0, "hit_rate": None, "avg_return_pct": None, "avg_excess_pct": None}
    excess = [call["excess_pct"] for call in scored if call["excess_pct"] is not None]
    return {
        "evaluated": len(scored),
        "hits": sum(call["hit"] for call in scored),
        "hit_rate": round(100 * sum(call["hit"] for call in scored) / len(scored), 1),
        "avg_return_pct": round(sum(call["return_pct"] for call in scored) / len(scored), 2),
        "avg_excess_pct": round(sum(excess) / len(excess), 2) if excess else None,
    }


def score_analyses(
    outputs: list[dict[str, Any]], closes: dict[str, PriceSeries], horizon: int = DEFAULT_HORIZON
) -> dict[str, Any]:
    """Score every promising/discard call of ``outputs`` (rows with ``as_of`` and ``payload``)."""
    calls: list[dict[str, Any]] = []
    for output in outputs:
        as_of = output["as_of"]
        # as_of is stored as 00:00 UTC of the analysis day; a local-time read would shift it a day back.
        start = as_of.astimezone(UTC).date() if isinstance(as_of, datetime) else as_of
        payload = output["payload"] or {}
        for side, key in (("promising", "promising"), ("discard", "discard")):
            for item in payload.get(key) or []:
                ticker = str(item.get("ticker", "")).upper()
                outcome = forward_return(closes.get(ticker, []), start, horizon)
                call: dict[str, Any] = {"as_of": start, "ticker": ticker, "side": side, "exit_date": None,
                                        "return_pct": None, "benchmark_pct": None, "excess_pct": None, "hit": None}
                if outcome is not None:
                    exit_date, ret = outcome
                    bench = _benchmark_return(closes.get(BENCHMARK, []), start, exit_date)
                    call.update(exit_date=exit_date, return_pct=round(ret, 2),
                                benchmark_pct=None if bench is None else round(bench, 2),
                                excess_pct=None if bench is None else round(ret - bench, 2),
                                hit=ret > 0 if side == "promising" else ret < 0)
                calls.append(call)
    calls.sort(key=lambda call: (call["as_of"], call["ticker"]), reverse=True)
    return {
        "horizon_days": horizon,
        "pending": sum(call["hit"] is None for call in calls),
        "promising": _summary([c for c in calls if c["side"] == "promising"]),
        "discard": _summary([c for c in calls if c["side"] == "discard"]),
        "calls": calls[:30],
    }
