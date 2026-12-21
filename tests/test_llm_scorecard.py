from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.llm import LlmRepository
from brain.llm.scorecard import score_analyses
from collector.local_repository import LocalPostgresRepository


def _series(start: date, *closes: float) -> list[tuple[date, Decimal]]:
    return [(start + timedelta(days=i), Decimal(str(close))) for i, close in enumerate(closes)]


def test_calls_are_scored_on_direction_and_excess_over_the_sp500() -> None:
    day = date(2026, 1, 5)
    # Stored as 00:00 UTC, read back in Mexico time (the previous evening): must still mean Jan 5.
    as_of = datetime(2026, 1, 5, tzinfo=UTC).astimezone(ZoneInfo("America/Mexico_City"))
    closes = {
        "ZZUP": _series(day, 10, 11),
        "ZZDOWN": _series(day, 10, 9),
        "ZZNEW": _series(day, 10),  # not enough days yet
        "^GSPC": _series(day, 100, 102),
    }
    payload = {
        "promising": [{"ticker": "zzup"}, {"ticker": "ZZDOWN"}],
        "discard": [{"ticker": "ZZDOWN"}, {"ticker": "ZZNEW"}],
    }

    result = score_analyses([{"as_of": as_of, "payload": payload}], closes, horizon=1)

    assert result["pending"] == 1
    assert result["promising"] == {
        "evaluated": 2, "hits": 1, "hit_rate": 50.0, "avg_return_pct": 0.0, "avg_excess_pct": -2.0,
    }
    assert result["discard"]["hits"] == 1 and result["discard"]["evaluated"] == 1
    up = next(c for c in result["calls"] if c["ticker"] == "ZZUP")
    assert up["as_of"] == day and up["return_pct"] == 10.0 and up["excess_pct"] == 8.0 and up["hit"] is True


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_scorecard_endpoint_scores_stored_analyses(client: TestClient, repository: LocalPostgresRepository) -> None:
    for ticker, closes in {"ZZUP": [10, 10, 12], "^GSPC": [100, 100, 100]}.items():
        asset_id = repository.get_or_create_asset(ticker, asset_class="stock")
        repository.upsert_prices(asset_id, pd.DataFrame({
            "timestamp": pd.date_range("2026-01-05", periods=3, freq="D", tz="UTC"),
            "open": closes, "high": closes, "low": closes, "close": closes, "volume": [1, 1, 1],
        }))
    repository.connection.execute("DELETE FROM llm_outputs WHERE kind = 'daily_analysis'")
    LlmRepository(connection=repository.connection).insert_output(
        kind="daily_analysis", subject=None, as_of=datetime(2026, 1, 5, tzinfo=UTC), model="m",
        prompt_version="analysis-v1", payload={"promising": [{"ticker": "ZZUP"}], "discard": []},
    )

    body = client.get("/api/ai/scorecard?horizon_days=2").json()

    assert body["analyses"] == 1 and body["pending"] == 0
    assert body["promising"]["hits"] == 1 and body["promising"]["avg_excess_pct"] == 20.0
    assert "no es una recomendación" in body["note"]
    assert client.get("/api/ai/scorecard?horizon_days=0").status_code == 422
