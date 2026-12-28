"""Compound growth of a starting amount plus a fixed monthly contribution.

Pure ``Decimal`` arithmetic on cents, rounded only in the answer. The yearly
return, fee and inflation are assumptions typed by the user and stay constant:
real markets do not. Taxes and trading commissions are left out.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any

MONTHS = 12


def _monthly(yearly_factor: Decimal) -> Decimal:
    return yearly_factor ** (Decimal(1) / MONTHS)


def _cents(value: Decimal) -> int:
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def grow(
    *, initial_cents: int, monthly_cents: int, years: int, return_pct: Decimal, fee_pct: Decimal,
    inflation_pct: Decimal,
) -> dict[str, Any]:
    """Contributions land at the end of each month; the fee is taken from the balance.

    ``real_*`` figures are in today's money. ``fee_cost_cents`` is what the same
    money would have been worth without the fee, minus what it is worth with it.
    """
    gross = _monthly(1 + return_pct / 100)
    net = gross * _monthly(1 - fee_pct / 100)
    prices = _monthly(1 + inflation_pct / 100)

    contributed = initial_cents
    value = without_fee = real_contributed = Decimal(initial_cents)
    level = Decimal(1)

    def row(year: int) -> dict[str, int]:
        return {"year": year, "contributed_cents": contributed, "value_cents": _cents(value),
                "real_value_cents": _cents(value / level)}

    timeline = [row(0)]
    for month in range(1, years * MONTHS + 1):
        level *= prices
        value = value * net + monthly_cents
        without_fee = without_fee * gross + monthly_cents
        contributed += monthly_cents
        real_contributed += monthly_cents / level
        if month % MONTHS == 0:
            timeline.append(row(month // MONTHS))
    return {
        "contributed_cents": contributed,
        "real_contributed_cents": _cents(real_contributed),
        "value_cents": _cents(value),
        "real_value_cents": _cents(value / level),
        "fee_cost_cents": _cents(without_fee - value),
        "timeline": timeline,
    }
