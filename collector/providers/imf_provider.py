"""IMF World Economic Outlook through the DataMapper API: free and without a key.

The API ignores its country filter, so each figure comes for every country and is
filtered here. It refuses client names it does not know (HTTP 403), so requests go out
with the library's own. Network errors propagate to ``collector/run_country_job.py``.
"""

from __future__ import annotations

from collections.abc import Callable, Collection
from decimal import Decimal, InvalidOperation
from typing import Any

import requests

IMF_URL = "https://www.imf.org/external/datamapper/api/v1"
REQUEST_TIMEOUT_SECONDS = 40

ImfFetch = Callable[[str], dict[str, Any]]


def fetch_imf(path: str) -> dict[str, Any]:
    response = requests.get(f"{IMF_URL}/{path}", timeout=REQUEST_TIMEOUT_SECONDS)
    response.raise_for_status()
    return response.json()


def editions(fetch: ImfFetch = fetch_imf) -> dict[str, str]:
    """{indicator: edition}, for example "World Economic Outlook (October 2026)"."""
    listed = fetch("indicators").get("indicators") or {}
    return {code: str(row["source"]).strip() for code, row in listed.items() if (row or {}).get("source")}


def yearly_values(
    indicator: str, countries: Collection[str], since: int, until: int, fetch: ImfFetch = fetch_imf
) -> list[tuple[str, int, Decimal]]:
    """(country, year, value) for the years asked. What the IMF does not publish is left
    out, never filled with a zero."""
    found = (fetch(indicator).get("values") or {}).get(indicator) or {}
    rows = []
    for country in countries:
        for year, raw in (found.get(country) or {}).items():
            if not year.isdigit() or not since <= int(year) <= until or raw is None or isinstance(raw, bool):
                continue
            try:
                value = Decimal(str(raw))
            except InvalidOperation:
                continue
            if value.is_finite():
                rows.append((country, int(year), value))
    return rows
