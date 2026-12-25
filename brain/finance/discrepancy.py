"""Compare a calendar year's outflows with the income declared to the SAT.

LISR art. 91: a natural person may be presumed to have undeclared income when
the outflows of a calendar year exceed the declared income of that year.
Spending, purchases of goods, deposits in bank accounts, investments and credit
card payments count; transfers between the person's own accounts do not. Source:
https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf (read 2026-12-23).

Faro only adds up what the user recorded. It never says a discrepancy exists.
Pure functions, no database.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from brain.finance.currency import base_amount_cents


def yearly_outflows(transactions: Iterable[Mapping[str, Any]]) -> dict[str, int]:
    """Ledger totals in base cents. Transfers are left out: they are the user's own accounts."""
    income = expense = unconverted = 0
    for row in transactions:
        if row["kind"] not in ("income", "expense"):
            continue
        cents = base_amount_cents(row)
        if cents is None:
            unconverted += 1
        elif row["kind"] == "income":
            income += cents
        else:
            expense += cents
    return {"recorded_income_cents": income, "recorded_expense_cents": expense, "unconverted_transactions": unconverted}


def net_invested_cents(operations: Iterable[Mapping[str, Any]], year: int) -> int:
    """MXN put into the investment ledger in ``year``: purchases minus sales, never below zero."""
    total = 0
    for row in operations:
        if row["trade_date"].year != year or row["kind"] not in ("buy", "sell"):
            continue
        amount = row["amount_cents"] if row["kind"] == "buy" else -row["amount_cents"]
        total += round((amount + row["fee_cents"]) * row["fx_rate_to_mxn"])
    return max(total, 0)


def compare(outflows_cents: int, declared_income_cents: int) -> dict[str, Any]:
    difference = outflows_cents - declared_income_cents
    return {
        "outflows_cents": outflows_cents,
        "declared_income_cents": declared_income_cents,
        "difference_cents": difference,
        "outflows_exceed_income": difference > 0,
    }
