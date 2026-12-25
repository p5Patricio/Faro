"""How much of the yearly cap on personal deductions the invoices already use.

LISR art. 151, last paragraph: the total cannot exceed the lesser of five annual
UMA or 15 % of the person's total income. Fraction V (retirement) is outside
that cap, and so are medical expenses for disability (fraction I). Read at
https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf on 2026-12-23.

A worksheet for the accountant, not a tax computation. Pure functions.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from decimal import Decimal
from typing import Any

from brain.finance.cfdi import CASH_PAYMENT_FORM, PERSONAL_DEDUCTION_USES

# Uses with their own rules, which do not take up the general cap.
OUTSIDE_CAP: dict[str, str] = {
    "D02": "Los gastos por incapacidad o discapacidad no entran en el tope general (LISR art. 151 fr. I).",
    "D06": "El ahorro para el retiro tiene su propio tope (LISR art. 151 fr. V).",
    "D09": "Estas cuentas y seguros tienen su propio tope (LISR art. 151 fr. V o art. 185).",
    "D10": "Las colegiaturas se rigen por un decreto aparte, con límites por nivel escolar.",
}
# Art. 151 fr. I requires transfer, card or cheque for medical fees.
NO_CASH_USES = frozenset({"D01", "D02"})


def used_deductions(documents: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """MXN income invoices added up by use: inside the cap, outside it, and paid in cash."""
    inside = cash = other_currency = 0
    by_use: dict[str, int] = {}
    for document in documents:
        use = document["uso_cfdi"]
        if use not in PERSONAL_DEDUCTION_USES or document["invoice_type"] != "I":
            continue
        if document["currency"] != "MXN":
            other_currency += 1
            continue
        if use in NO_CASH_USES and document["payment_form"] == CASH_PAYMENT_FORM:
            cash += document["total_cents"]
            continue
        by_use[use] = by_use.get(use, 0) + document["total_cents"]
        if use not in OUTSIDE_CAP:
            inside += document["total_cents"]
    return {
        "used_cents": inside,
        "cash_excluded_cents": cash,
        "other_currency_count": other_currency,
        "by_use": [
            {"uso_cfdi": use, "label": PERSONAL_DEDUCTION_USES[use][0], "total_cents": cents,
             "outside_cap_reason": OUTSIDE_CAP.get(use)}
            for use, cents in sorted(by_use.items())
        ],
    }


def deduction_cap(
    total_income_cents: int, uma_annual: Decimal, uma_count: Decimal, income_pct: Decimal
) -> dict[str, Any]:
    by_uma = int(uma_annual * uma_count * 100)
    by_income = int(total_income_cents * income_pct / 100)
    return {
        "cap_cents": min(by_uma, by_income), "by_uma_cents": by_uma, "by_income_cents": by_income,
        "limited_by": "ingresos" if by_income < by_uma else "uma",
    }
