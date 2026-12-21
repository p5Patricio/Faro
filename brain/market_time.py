"""Price-age helpers that ignore the hours when a market is closed by design."""

from __future__ import annotations

from datetime import datetime, timedelta


def is_always_open(ticker: str) -> bool:
    """Crypto pairs (``BTC-USD``) trade every day; stocks, ETFs, indices and FX do not."""
    return ticker.upper().endswith("-USD")


def price_age_hours(ticker: str, latest: datetime, now: datetime) -> float:
    """Hours since ``latest``, skipping Saturdays and Sundays (UTC) unless the
    asset trades every day, so a Friday close is not stale on Sunday."""
    if now <= latest:
        return 0.0
    if is_always_open(ticker):
        return (now - latest).total_seconds() / 3600
    seconds = 0.0
    cursor = latest
    while cursor < now:
        next_day = (cursor + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        segment_end = min(next_day, now)
        if cursor.weekday() < 5:
            seconds += (segment_end - cursor).total_seconds()
        cursor = segment_end
    return seconds / 3600
