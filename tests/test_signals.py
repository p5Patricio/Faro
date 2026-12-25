from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import psycopg
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.signals import evaluate_licenses
from collector.local_repository import LocalPostgresRepository

START = date(2026, 1, 5)
FLAT_INDEX = [(START + timedelta(days=n), Decimal(100)) for n in range(120)]


def _calls(count: int, outcome: float, action: str = "BUY", spacing: int = 7) -> list[dict]:
    days = [START + timedelta(days=n * spacing) for n in range(count)]
    return [
        {"ticker": "AAA", "action": action, "day": day, "exit_day": day + timedelta(days=5), "outcome_return": outcome}
        for day in days
    ]


def test_license_needs_enough_independent_calls() -> None:
    assert evaluate_licenses(_calls(4, -0.01), FLAT_INDEX)["AAA"]["status"] == "trial"
    # Ten daily calls overlap: they count as two.
    assert evaluate_licenses(_calls(10, -0.01, spacing=1), FLAT_INDEX)["AAA"]["calls"] == 2


def test_license_is_revoked_when_calls_do_not_beat_the_index() -> None:
    rising = [(day, Decimal(100) * (1 + Decimal(n) / 100)) for n, (day, _) in enumerate(FLAT_INDEX)]

    assert evaluate_licenses(_calls(5, 0.02), FLAT_INDEX)["AAA"]["status"] == "active"
    assert evaluate_licenses(_calls(5, 0.02), rising)["AAA"]["status"] == "revoked"  # the index earned more
    assert evaluate_licenses(_calls(5, -0.02, "SELL"), FLAT_INDEX)["AAA"]["status"] == "active"
    assert evaluate_licenses(_calls(5, 0.02, "SELL"), FLAT_INDEX)["AAA"]["status"] == "revoked"


def test_calls_without_index_prices_are_not_judged() -> None:
    assert evaluate_licenses(_calls(5, 0.02), []) == {}


def test_revoked_ticker_leaves_the_ranking_and_is_reported(
    repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    db_connection.execute("DELETE FROM predictions")

    def asset(ticker: str, asset_class: str) -> str:
        row = db_connection.execute(
            "INSERT INTO assets (ticker, name, asset_class) VALUES (%s, %s, %s) "
            "ON CONFLICT (ticker) DO UPDATE SET name = excluded.name RETURNING id",
            (ticker, ticker, asset_class),
        ).fetchone()
        assert row is not None
        return str(row[0])

    index, bad, new = asset("^GSPC", "index"), asset("ZZBAD", "stock"), asset("ZZNEW", "stock")
    run = db_connection.execute(
        "INSERT INTO model_runs (model_name, model_version, feature_set, label_method, horizon) "
        "VALUES ('m', 'v-license', 'technical_v2', 'triple_barrier', 5) RETURNING id"
    ).fetchone()
    assert run is not None
    midnight = datetime.now(tz=UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    db_connection.execute("DELETE FROM prices WHERE asset_id = %s", (index,))
    for age in range(70):
        db_connection.execute(
            "INSERT INTO prices (asset_id, timestamp, open, high, low, close, volume) "
            "VALUES (%s, %s, 100, 100, 100, 100, 1)", (index, midnight - timedelta(days=age)),
        )
    for week in range(1, 7):
        day = midnight - timedelta(days=7 * week)
        db_connection.execute(
            "INSERT INTO predictions (asset_id, model_run_id, timestamp, action, confidence) "
            "VALUES (%s, %s, %s, 'BUY', 0.9)", (bad, run[0], day),
        )
        db_connection.execute(
            "INSERT INTO labels_daily (asset_id, timestamp, label_method, horizon, label, outcome_return, "
            "label_exit_timestamp) VALUES (%s, %s, 'triple_barrier', 5, 'SELL', -0.015, %s)",
            (bad, day, day + timedelta(days=3)),
        )
    db_connection.execute(
        "INSERT INTO predictions (asset_id, model_run_id, timestamp, action, confidence) "
        "VALUES (%s, %s, %s, 'BUY', 0.7)", (new, run[0], midnight),
    )
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        body = TestClient(app).get("/api/dashboard/signals").json()
    finally:
        app.dependency_overrides.clear()

    assert [(row["ticker"], row["license"]) for row in body["promising"]] == [("ZZNEW", "trial")]
    assert body["revoked"] == [
        {"ticker": "ZZBAD", "status": "revoked", "calls": 6, "mean_excess_pct": -1.5, "name": "ZZBAD"}
    ]
