"""Reading rules for the JSON reports operational jobs write to ``reports/*.json``.

Contract for producers:

- ``errors`` and ``skipped`` are lists of issue dicts (see ``Issue``).
- ``failed`` is present only when the job failed as a whole (for example the
  database was unreachable); per-item problems never set it, because
  ``ops.notification_dispatch`` turns ``failed > 0`` into a job-failure alert.
- ``status`` (``ok`` / ``skipped`` / ``failed``) and ``reason`` explain a run
  that did not do its work.

Consumers read reports only through these helpers, so an older report that
still holds an integer ``errors`` count (or any other unexpected shape) is
summarized instead of crashing the notifier.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, TypedDict


class Issue(TypedDict, total=False):
    """One problem inside a report. ``item`` names what failed (a ticker, a
    series id, ``market:ticker``); older producers use ``ticker`` and
    ``error``/``detail`` instead of ``item`` and ``reason``."""

    item: str
    ticker: str
    reason: str
    error: str
    detail: str


def _as_count(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return max(value, 0)


def issues(report: Mapping[str, Any], key: str) -> list[dict[str, Any]]:
    """The issue dicts stored under ``key``; a count or any other shape gives ``[]``."""
    value = report.get(key)
    if not isinstance(value, list):
        return []
    return [entry if isinstance(entry, dict) else {"reason": str(entry)} for entry in value]


def issue_count(report: Mapping[str, Any], key: str) -> int:
    """How many issues ``key`` holds, whether stored as a list or as a legacy count."""
    value = report.get(key)
    if isinstance(value, list):
        return len(value)
    return _as_count(value) or 0


def failed_count(report: Mapping[str, Any]) -> int:
    """``failed`` as the report sets it; per-item ``errors`` never count as a job failure."""
    return _as_count(report.get("failed")) or 0


def issue_label(issue: Mapping[str, Any]) -> dict[str, Any]:
    """Normalize an issue into the ``{ticker, reason}`` pair the notifier renders."""
    return {
        "ticker": issue.get("item") or issue.get("ticker"),
        "reason": issue.get("reason") or issue.get("error") or issue.get("detail"),
    }
