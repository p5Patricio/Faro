"""Shared value-formatting helpers for API service modules."""

from __future__ import annotations

from typing import Any

import pandas as pd


def _isoformat_value(value: Any) -> str | None:
    if value is None or pd.isna(value):
        return None
    return pd.Timestamp(value).isoformat()
