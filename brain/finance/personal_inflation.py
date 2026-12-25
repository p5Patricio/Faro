"""The user's own inflation, from the products repeated across their invoices.

A Laspeyres index: what last year's basket costs at this year's unit prices.
A product is the same issuer, description and unit; its unit price is the total
paid (before discounts and VAT) over the quantity bought in each 12-month
window. Pure functions, no database.

It measures only what was invoiced and repeated, so ``coverage_pct`` says how
much of last year's invoiced spending it represents.
"""

from __future__ import annotations

import unicodedata
from collections.abc import Iterable, Mapping
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

MIN_PRODUCTS = 5
# A unit price that triples or falls to a third is another presentation, not inflation.
MAX_RATIO = Decimal(3)


def _normalize(text: str | None) -> str:
    plain = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return " ".join(plain.lower().split())


def _quantity(raw: Any) -> Decimal | None:
    try:
        value = Decimal(str(raw))
    except InvalidOperation:
        return None
    return value if value.is_finite() and value > 0 else None


def _year_before(day: date) -> date:
    return day.replace(year=day.year - 1, day=28) if (day.month, day.day) == (2, 29) else day.replace(year=day.year - 1)


def personal_inflation(documents: Iterable[Mapping[str, Any]], today: date) -> dict[str, Any]:
    middle = _year_before(today)
    start = _year_before(middle)
    # product -> [previous window, last window], each [cents, quantity]
    basket: dict[tuple[str, str, str], list[list[Decimal]]] = {}
    names: dict[tuple[str, str, str], tuple[str, str]] = {}
    without_quantity = 0
    for document in documents:
        issued = document["issued_at"]
        day = issued.date() if isinstance(issued, datetime) else issued
        if not start < day <= today or document["invoice_type"] != "I" or document["currency"] != "MXN":
            continue
        for concept in document["concepts"]:
            quantity = _quantity(concept.get("cantidad"))
            if quantity is None:
                without_quantity += 1
                continue
            if concept["importe_cents"] <= 0:
                continue
            key = (document["issuer_rfc"], _normalize(concept.get("descripcion")), concept.get("clave_unidad") or "")
            totals = basket.setdefault(key, [[Decimal(0), Decimal(0)], [Decimal(0), Decimal(0)]])[int(day > middle)]
            totals[0] += concept["importe_cents"]
            totals[1] += quantity
            names[key] = (concept.get("descripcion") or "", document.get("issuer_name") or "")

    products: list[dict[str, Any]] = []
    before = after = Decimal(0)
    different = 0
    for key, ((old_cents, old_quantity), (new_cents, new_quantity)) in basket.items():
        if not old_quantity or not new_quantity:
            continue
        ratio = (new_cents / new_quantity) / (old_cents / old_quantity)
        if not 1 / MAX_RATIO < ratio < MAX_RATIO:
            different += 1
            continue
        before += old_cents
        after += old_cents * ratio
        products.append({
            "description": names[key][0], "issuer": names[key][1], "spent_cents": int(old_cents),
            "old_price_cents": round(old_cents / old_quantity), "new_price_cents": round(new_cents / new_quantity),
            "change_pct": round(float(ratio - 1) * 100, 1),
        })
    invoiced = sum((windows[0][0] for windows in basket.values()), Decimal(0))
    enough = len(products) >= MIN_PRODUCTS
    return {
        "data_sufficient": enough,
        "inflation_pct": round(float(after / before - 1) * 100, 1) if enough else None,
        "coverage_pct": round(float(before / invoiced) * 100, 1) if invoiced else None,
        "products_count": len(products),
        "min_products": MIN_PRODUCTS,
        "different_presentation_count": different,
        "without_quantity_count": without_quantity,
        "from": start, "middle": middle, "to": today,
        "products": sorted(products, key=lambda row: row["spent_cents"], reverse=True)[:30],
    }
