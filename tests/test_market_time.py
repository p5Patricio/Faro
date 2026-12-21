from datetime import UTC, datetime
from types import SimpleNamespace

import pandas as pd

from api.services.alerts import build_operational_alerts
from brain.market_time import price_age_hours

FRIDAY_BAR = datetime(2026, 12, 18, tzinfo=UTC)
# Sunday 22:30 in Mexico City, already Monday 04:30 UTC.
SUNDAY_NIGHT = datetime(2026, 12, 21, 4, 30, tzinfo=UTC)


def test_stock_age_skips_the_weekend():
    assert price_age_hours("AAPL", FRIDAY_BAR, SUNDAY_NIGHT) == 28.5


def test_crypto_age_counts_every_hour():
    assert price_age_hours("BTC-USD", FRIDAY_BAR, SUNDAY_NIGHT) == 76.5


def test_weekday_age_is_unchanged():
    tuesday = datetime(2026, 12, 15, 6, tzinfo=UTC)
    thursday = datetime(2026, 12, 17, 18, tzinfo=UTC)
    assert price_age_hours("AAPL", tuesday, thursday) == 60.0


def _codes(ticker: str, now: datetime) -> list[str]:
    prices = pd.DataFrame({"timestamp": [FRIDAY_BAR]})
    alerts = build_operational_alerts(
        ticker, prices, {"id": 1}, SimpleNamespace(summary={}), 72.0, 1, 0.0, -1.0, now=now
    )
    return [alert["code"] for alert in alerts]


def test_friday_close_is_not_stale_on_sunday_but_crypto_is():
    assert "stale_prices" not in _codes("AAPL", SUNDAY_NIGHT)
    assert "stale_prices" in _codes("BTC-USD", SUNDAY_NIGHT)
