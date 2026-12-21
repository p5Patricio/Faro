"""Valuation ratios from SEC filings and the latest close (informational only).

Ratios use the last fiscal year's net income and the latest reported balance
sheet, both as filed (``filed_date``), against today's market value. They say
whether a stock looks expensive *relative to its own numbers and its peers*;
they are not a recommendation.
"""

from __future__ import annotations

from decimal import Decimal
from statistics import median
from typing import Any

FACT_CONCEPTS = (
    "NetIncomeLoss",
    "StockholdersEquity",
    "LongTermDebt",
    "LongTermDebtNoncurrent",
    "EntityCommonStockSharesOutstanding",
    "WeightedAverageNumberOfSharesOutstandingBasic",
)
ANNUAL_ONLY = ("NetIncomeLoss", "WeightedAverageNumberOfSharesOutstandingBasic")
METRICS = ("pe", "pb", "debt_to_equity", "roe")

Facts = dict[str, dict[str, Any]]  # concept -> {"value": Decimal, "period_end": date, ...}


def _first(facts: Facts, *concepts: str) -> Decimal | None:
    for concept in concepts:
        if concept in facts:
            return facts[concept]["value"]
    return None


def ratios(facts: Facts, price: Decimal) -> dict[str, float | None]:
    """P/U, P/VL, deuda/capital and ROE; ``None`` when a ratio is meaningless
    (missing input, losses for P/U, negative equity)."""
    shares = _first(facts, "EntityCommonStockSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic")
    income = _first(facts, "NetIncomeLoss")
    equity = _first(facts, "StockholdersEquity")
    debt = _first(facts, "LongTermDebt", "LongTermDebtNoncurrent")
    cap = price * shares if shares else None
    positive_equity = equity is not None and equity > 0

    def ratio(top: Decimal | None, bottom: Decimal | None) -> float | None:
        return round(float(top / bottom), 2) if top is not None and bottom else None

    return {
        "pe": ratio(cap, income) if income is not None and income > 0 else None,
        "pb": ratio(cap, equity) if positive_equity else None,
        "debt_to_equity": ratio(debt, equity) if positive_equity else None,
        "roe": round(float(income / equity) * 100, 1) if income is not None and positive_equity else None,  # type: ignore[operator]
    }


def peer_medians(all_ratios: list[dict[str, float | None]]) -> dict[str, float | None]:
    """Median of each ratio across the peers that have it."""
    out: dict[str, float | None] = {}
    for metric in METRICS:
        values = [value for r in all_ratios if (value := r[metric]) is not None]
        out[metric] = round(median(values), 2) if values else None
    return out
