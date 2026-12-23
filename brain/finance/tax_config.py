"""Read the tax parameters and the calendar kept in ``config/tax``.

Every figure keeps its verification status and source, so the screens can show
where it comes from. Nothing is defaulted: a missing year or key is ``None``.
"""

from __future__ import annotations

from datetime import date, timedelta
from functools import cache
from pathlib import Path
from typing import Any

import yaml

TAX_DIR = Path(__file__).resolve().parents[2] / "config" / "tax"


@cache
def _read(name: str) -> dict[str, Any]:
    path = TAX_DIR / name
    return yaml.safe_load(path.read_text(encoding="utf-8")) if path.exists() else {}


def parameter(year: int, key: str) -> dict[str, Any] | None:
    """One entry of ``{year}.yaml`` (value, status, source_url, ...), or None."""
    return _read(f"{year}.yaml").get("params", {}).get(key)


def upcoming_events(today: date, days: int) -> list[dict[str, Any]]:
    """Dated events from ``today`` through ``days`` ahead, soonest first.

    Entries without a reliable date (``date: null``) are left out."""
    until = today + timedelta(days=days)
    events = [
        event
        for year in range(today.year, until.year + 1)
        for event in _read(f"calendario-{year}.yaml").get("events", [])
        if event["date"] is not None and today <= event["date"] <= until
    ]
    return sorted(
        ({**event, "days_left": (event["date"] - today).days} for event in events),
        key=lambda event: (event["date"], event["title"]),
    )


def calendar_years() -> list[int]:
    return sorted(int(path.stem.removeprefix("calendario-")) for path in TAX_DIR.glob("calendario-*.yaml"))
