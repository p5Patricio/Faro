from __future__ import annotations

from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pandas as pd

from collector.run_dividend_job import listing_currency, run_dividend_job


class FakeRepository:
    def __init__(self, assets: list[dict[str, Any]], *, table: bool = True) -> None:
        self.assets, self.table, self.saved = assets, table, []

    def relation_exists(self, name: str) -> bool:
        return self.table

    def get_assets(self) -> list[dict[str, Any]]:
        return self.assets

    def insert_dividends(self, asset_id, rows, currency, source) -> int:
        self.saved.append((asset_id, rows, currency, source))
        return len(rows)


def _factory(ticker: str) -> SimpleNamespace:
    if ticker == "ZZBAD":
        raise RuntimeError("yahoo down")
    index = pd.DatetimeIndex(["2026-05-08 07:30", "2026-08-07 07:30"]).tz_localize("America/Mexico_City")
    return SimpleNamespace(dividends=pd.Series([0.62, float("nan")], index=index))


def test_dividends_are_stored_per_share_by_ex_date_in_the_listing_currency() -> None:
    repo = FakeRepository([
        {"id": "a1", "ticker": "ZZFIB11.MX", "asset_class": "fibra"},
        {"id": "a2", "ticker": "BTC-USD", "asset_class": "crypto"},  # no dividends: not asked
        {"id": "a3", "ticker": "ZZBAD", "asset_class": "stock"},
    ])

    report = run_dividend_job(repo, ticker_factory=_factory)

    assert repo.saved == [("a1", [(date(2026, 5, 8), Decimal("0.62"))], "MXN", "yfinance")]
    assert report["stored"] == 1 and report["tickers"] == 1
    assert report["errors"] == [{"item": "ZZBAD", "reason": "RuntimeError: yahoo down"}]
    assert "failed" not in report
    assert [listing_currency(t) for t in ("SPY", "RY.TO", "FUNO11.MX")] == ["USD", "CAD", "MXN"]


def test_job_skips_until_the_migration_is_applied() -> None:
    report = run_dividend_job(FakeRepository([], table=False), ticker_factory=_factory)

    assert report["status"] == "skipped" and "0023" in report["reason"]
