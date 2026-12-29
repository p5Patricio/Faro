"""Reference data of the ETFs in the catalog (``config/etf_guide.json``): what each one follows,
what it charges and how often it trades in Mexico. Informational: no ranking and no advice.

Expense ratios are typed from the page in ``source`` on ``verified_on`` and change over time.
"""

from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from pathlib import Path
from typing import Any

GUIDE_FILE = Path(__file__).resolve().parent.parent / "config" / "etf_guide.json"

CATEGORIES = {
    "eeuu": "EE. UU., mercado amplio",
    "eeuu_tamano": "EE. UU., medianas y pequeñas",
    "eeuu_estilo": "EE. UU., estilo y dividendos",
    "mexico": "México",
    "global": "Global y regiones",
    "pais": "Un solo país",
    "sector": "Sectores",
    "bonos": "Bonos",
    "materias": "Materias primas",
}
HOLDINGS = ("acciones", "bonos", "metal", "futuros")


def parse_guide(raw: dict[str, Any]) -> dict[str, Any]:
    """Validate the document and sort each category from the cheapest fund up."""
    seen: set[str] = set()
    for fund in raw["funds"]:
        ticker = fund["ticker"]
        try:
            fee = Decimal(fund["expense_pct"])
        except InvalidOperation:
            raise ValueError(f"{ticker}: expense_pct is not a number") from None
        if ticker in seen or fund["category"] not in CATEGORIES or fund["holds"] not in HOLDINGS:
            raise ValueError(f"{ticker}: repeated ticker, unknown category or unknown holdings")
        if not 0 <= fee < 5 or not fund["source"].startswith("https://"):
            raise ValueError(f"{ticker}: the expense ratio needs a plausible value and its source")
        seen.add(ticker)
    order = list(CATEGORIES)
    funds = sorted(raw["funds"], key=lambda f: (order.index(f["category"]), Decimal(f["expense_pct"]), f["ticker"]))
    return {
        "verified_on": raw["verified_on"],
        "mx_window": raw["mx_window"],
        "categories": [{"key": key, "label": label} for key, label in CATEGORIES.items()],
        "funds": funds,
    }


@lru_cache(maxsize=1)
def load_guide() -> dict[str, Any]:
    return parse_guide(json.loads(GUIDE_FILE.read_text(encoding="utf-8")))
