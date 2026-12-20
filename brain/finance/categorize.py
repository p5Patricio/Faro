"""Pure merchant-text categorization (no database, no network).

A rule is a case-insensitive substring of the *normalized* merchant. Rules are
tried by priority (lower first), then longer pattern first, so a specific
learned rule beats a generic seed one.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Mapping
from typing import Any

_NOISE = re.compile(r"[\d*]+")
_SPACES = re.compile(r"\s+")


def normalize_merchant(text: str | None) -> str:
    """Uppercase, strip accents, turn digits/asterisks into spaces and collapse
    whitespace. ``None`` normalizes to an empty string."""
    if not text:
        return ""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return _SPACES.sub(" ", _NOISE.sub(" ", stripped.upper())).strip()


def match_category(merchant: str | None, kind: str | None, rules: Iterable[Mapping[str, Any]]) -> str | None:
    """The ``category_id`` of the first rule matching ``merchant`` for ``kind``,
    or ``None``. Rules need ``pattern``, ``kind`` (None = any), ``category_id``
    and ``priority``."""
    haystack = f" {normalize_merchant(merchant)} "
    if haystack.strip() == "":
        return None
    ordered = sorted(rules, key=lambda r: (r.get("priority", 100), -len(str(r["pattern"]))))
    for rule in ordered:
        if rule.get("kind") not in (None, kind):
            continue
        needle = normalize_merchant(str(rule["pattern"]))
        # Trailing/leading spaces in a seed pattern ("EXTRA ", "GAS ") are
        # meaningful word boundaries, so test against the space-padded text.
        raw = str(rule["pattern"]).upper()
        probe = (" " if raw.startswith(" ") else "") + needle + (" " if raw.endswith(" ") else "")
        if needle and probe in haystack:
            return str(rule["category_id"])
    return None
