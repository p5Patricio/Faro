from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers.dashboard import MEXICO_TZ, get_now
from collector.local_repository import LocalPostgresRepository


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _insert_asset(conn: psycopg.Connection, ticker: str, name: str, asset_class: str) -> str:
    row = conn.execute(
        "INSERT INTO assets (ticker, name, asset_class) VALUES (%s, %s, %s) RETURNING id",
        (ticker, name, asset_class),
    ).fetchone()
    return str(row[0])


def test_signals_ranking_order_and_crypto_separation(
    client: TestClient, db_connection: psycopg.Connection
) -> None:
    db_connection.execute("DELETE FROM predictions")
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    msft = _insert_asset(db_connection, "MSFT", "Microsoft", "stock")
    nvda = _insert_asset(db_connection, "NVDA", "Nvidia", "stock")
    intc = _insert_asset(db_connection, "INTC", "Intel", "stock")
    xom = _insert_asset(db_connection, "XOM", "Exxon", "stock")
    btc = _insert_asset(db_connection, "BTC-USD", "Bitcoin", "crypto")

    t_old = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    t_new = datetime(2026, 11, 27, 12, 0, tzinfo=UTC)
    for asset_id, ts, action, conf, exp_ret in [
        (aapl, t_old, "SELL", "0.95", None),  # superseded by newer AAPL BUY
        (aapl, t_new, "BUY", "0.91", "0.04"),
        (msft, t_new, "BUY", "0.72", None),
        (nvda, t_new, "HOLD", "0.52", None),
        (intc, t_new, "SELL", "0.88", "-0.05"),
        (xom, t_new, "SELL", "0.64", None),
        (btc, t_new, "BUY", "0.99", None),
    ]:
        db_connection.execute(
            "INSERT INTO predictions (asset_id, timestamp, action, confidence, expected_return) "
            "VALUES (%s, %s, %s, %s, %s)",
            (asset_id, ts, action, conf, exp_ret),
        )

    body = client.get("/api/dashboard/signals", params={"limit": 2}).json()
    assert body["data_sufficient"] is True
    assert [item["ticker"] for item in body["promising"]] == ["AAPL", "MSFT"]
    assert [item["ticker"] for item in body["discard"]] == ["INTC", "XOM"]
    assert [item["ticker"] for item in body["crypto"]] == ["BTC-USD"]
    assert body["promising"][0]["signal"] == "BUY"
    assert body["promising"][0]["expected_return"] == 0.04
    assert datetime.fromisoformat(body["promising"][0]["predicted_at"]).tzinfo is not None


def test_crypto_change_percentages_and_decimal_strings(
    client: TestClient, db_connection: psycopg.Connection
) -> None:
    db_connection.execute("DELETE FROM assets WHERE lower(coalesce(asset_class, '')) = 'crypto'")
    btc = _insert_asset(db_connection, "BTC-USD", "Bitcoin", "crypto")
    eth = _insert_asset(db_connection, "ETH-USD", "Ethereum", "crypto")
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")

    base = datetime(2026, 11, 20, 0, 0, tzinfo=UTC)
    btc_closes = ["100.00", "101.00", "102.00", "103.00", "104.00", "104.50", "105.00", "110.25"]
    for idx, close in enumerate(btc_closes):
        db_connection.execute(
            "INSERT INTO prices (asset_id, timestamp, close) VALUES (%s, %s, %s)",
            (btc, base + timedelta(days=idx), close),
        )
    db_connection.execute("INSERT INTO prices (asset_id, timestamp, close) VALUES (%s, %s, %s)", (eth, base, "3200.50"))
    db_connection.execute("INSERT INTO prices (asset_id, timestamp, close) VALUES (%s, %s, %s)", (aapl, base, "225.00"))

    body = client.get("/api/dashboard/crypto").json()
    assert body["data_sufficient"] is True
    by_ticker = {item["ticker"]: item for item in body["items"]}
    assert set(by_ticker) == {"BTC-USD", "ETH-USD"}
    assert by_ticker["BTC-USD"]["last_close"] == "110.25"
    assert by_ticker["BTC-USD"]["change_1d_pct"] == "5.00"
    assert by_ticker["BTC-USD"]["change_7d_pct"] == "10.25"
    assert by_ticker["BTC-USD"]["sparkline"] == btc_closes
    assert all(isinstance(v, str) for v in by_ticker["BTC-USD"]["sparkline"])
    assert (by_ticker["ETH-USD"]["change_1d_pct"], by_ticker["ETH-USD"]["change_7d_pct"]) == (None, None)


def test_news_empty_returns_data_sufficient_false_and_populated_summary(
    client: TestClient, db_connection: psycopg.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)

    empty_body = client.get("/api/news").json()
    assert empty_body["data_sufficient"] is False
    assert "FINNHUB_API_KEY" in empty_body["reason"]
    assert empty_body["items"] == []

    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    now = datetime.now(tz=UTC)
    db_connection.execute(
        "INSERT INTO news_headlines "
        "(asset_id, source, headline, published_at, url, sentiment_score, sentiment_label) VALUES "
        "(%s, 'finnhub', 'Apple beats expectations', %s, 'https://example.test/1', 0.8, 'positive'), "
        "(%s, 'finnhub', 'Supply chain delay', %s, 'https://example.test/2', -0.4, 'negative'), "
        "(%s, 'finnhub', 'Old headline', %s, 'https://example.test/3', 0.1, 'neutral')",
        (aapl, now - timedelta(hours=2), aapl, now - timedelta(days=2), aapl, now - timedelta(days=12)),
    )
    monkeypatch.setenv("FINNHUB_API_KEY", "sentinel-finnhub-secret-123")

    populated = client.get("/api/news", params={"limit": 2, "ticker": "aapl"})
    assert populated.status_code == 200
    assert "sentinel-finnhub-secret-123" not in populated.text
    body = populated.json()
    assert body["data_sufficient"] is True
    assert [i["headline"] for i in body["items"]] == ["Apple beats expectations", "Supply chain delay"]
    assert body["sentiment_summary"] == {
        "window_days": 7, "positive": 1, "neutral": 0, "negative": 1, "unscored": 0, "total": 2,
    }


def test_system_jobs_next_run_at_for_fixed_now(
    client: TestClient, db_connection: psycopg.Connection, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    backup = tmp_path / "faro-20261127-210000.tar.gpg"
    backup.touch()
    (tmp_path / "faro-20261128-210000.tar.gpg.part").touch()  # interrupted: does not count
    backed_up_at = datetime(2026, 11, 27, 21, 0, tzinfo=MEXICO_TZ)
    os.utime(backup, (backed_up_at.timestamp(), backed_up_at.timestamp()))
    monkeypatch.setenv("FARO_BACKUP_DIR", str(tmp_path))
    fixed_now = datetime(2026, 11, 28, 7, 0, tzinfo=ZoneInfo("America/Mexico_City"))
    app.dependency_overrides[get_now] = lambda: fixed_now

    bot_finished = datetime(2026, 11, 28, 6, 45, tzinfo=MEXICO_TZ)
    news_ingested = datetime(2026, 11, 28, 6, 6, tzinfo=MEXICO_TZ)
    digest_created = datetime(2026, 11, 28, 6, 15, tzinfo=MEXICO_TZ)
    analysis_created = datetime(2026, 11, 28, 6, 30, tzinfo=MEXICO_TZ)
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    db_connection.execute("DELETE FROM news_headlines")
    db_connection.execute("DELETE FROM llm_outputs")
    db_connection.execute(
        "INSERT INTO news_headlines (asset_id, source, headline, published_at, ingested_at) "
        "VALUES (%s, 'finnhub', 'News tick', %s, %s)",
        (aapl, news_ingested - timedelta(minutes=10), news_ingested),
    )
    db_connection.execute(
        "INSERT INTO llm_outputs (kind, subject, as_of, model, prompt_version, payload, created_at) VALUES "
        "('news_digest', NULL, %s, 'gemini-3.8-flash', 'digest-v1', '{}'::jsonb, %s), "
        "('daily_analysis', NULL, %s, 'gemini-4-hydrogen', 'analysis-v1', '{}'::jsonb, %s)",
        (digest_created, digest_created, analysis_created, analysis_created),
    )
    db_connection.execute(
        "INSERT INTO finance_sync_batches (source, status, started_at, finished_at) "
        "VALUES ('telegram', 'ok', %s, %s)",
        (bot_finished - timedelta(seconds=10), bot_finished),
    )

    jobs = {job["key"]: job for job in client.get("/api/system/jobs").json()["jobs"]}
    assert jobs["daily_cycle"]["next_run_at"] == "2026-11-29T06:20:00-06:00"
    assert jobs["daily_analysis"]["next_run_at"] == "2026-11-28T07:30:00-06:00"
    assert jobs["weekly_retrain"]["next_run_at"] == "2026-11-29T06:40:00-06:00"
    assert jobs["fundamental_ingestion"]["next_run_at"] == "2026-11-30T05:40:00-06:00"
    assert jobs["news_ingestion"]["next_run_at"] == "2026-11-28T07:05:00-06:00"
    assert jobs["news_digest"]["next_run_at"] == "2026-11-28T07:15:00-06:00"
    assert jobs["telegram_bot_sync"]["next_run_at"] == "2026-11-28T07:15:00-06:00"
    assert jobs["daily_backup"]["next_run_at"] == "2026-11-28T21:00:00-06:00"
    assert datetime.fromisoformat(jobs["daily_backup"]["last_run_at"]) == backed_up_at
    assert datetime.fromisoformat(jobs["news_ingestion"]["last_run_at"]) == news_ingested
    assert datetime.fromisoformat(jobs["news_digest"]["last_run_at"]) == digest_created
    assert datetime.fromisoformat(jobs["daily_analysis"]["last_run_at"]) == analysis_created
    assert datetime.fromisoformat(jobs["telegram_bot_sync"]["last_run_at"]) == bot_finished


@pytest.mark.parametrize(
    ("hour", "minute", "expected_next", "expected_digest_next"),
    [
        (5, 0, "2026-11-28T06:05:00-06:00", "2026-11-28T07:15:00-06:00"),
        (10, 20, "2026-11-28T11:05:00-06:00", "2026-11-28T11:15:00-06:00"),
        (23, 30, "2026-11-29T06:05:00-06:00", "2026-11-29T07:15:00-06:00"),
    ],
    ids=["before_window", "inside_window", "after_window"],
)
def test_system_jobs_hourly_news_next_run_at(
    client: TestClient, hour: int, minute: int, expected_next: str, expected_digest_next: str
) -> None:
    app.dependency_overrides[get_now] = lambda: datetime(2026, 11, 28, hour, minute, tzinfo=MEXICO_TZ)
    jobs = {job["key"]: job for job in client.get("/api/system/jobs").json()["jobs"]}
    assert jobs["news_ingestion"]["next_run_at"] == expected_next
    assert jobs["news_digest"]["next_run_at"] == expected_digest_next


def test_telegram_status_never_contains_token_and_503_when_db_down(
    client: TestClient, db_connection: psycopg.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = "999999:SENTINEL-DO-NOT-LEAK-TOKEN"
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", secret)
    db_connection.execute("DELETE FROM finance_sync_batches")
    db_connection.execute("DELETE FROM notifications")

    now = datetime.now(tz=UTC)
    db_connection.execute(
        "INSERT INTO finance_sync_batches (source, received_count, applied_count, status, started_at, finished_at) "
        "VALUES ('telegram', 5, 4, 'ok', %s, %s), ('telegram', 9, 9, 'ok', %s, %s)",
        (now - timedelta(hours=1), now - timedelta(minutes=59), now - timedelta(days=10), now - timedelta(days=10)),
    )
    db_connection.execute(
        "INSERT INTO notifications (rule_type, channel, dedupe_key, title, body, status, fired_at) "
        "VALUES ('signal_transition', 'telegram', 'test-dedupe-1', 'AAPL cambió a BUY', 'Detalle', 'sent', %s)",
        (now - timedelta(minutes=30),),
    )

    response = client.get("/api/telegram/status")
    assert response.status_code == 200
    assert secret not in response.text
    body = response.json()
    assert (body["configured"], body["data_sufficient"]) == (True, True)
    assert (body["syncs_last_7d"], body["messages_imported_last_7d"]) == (1, 4)
    assert datetime.fromisoformat(body["last_sync_at"]).tzinfo is not None
    assert {"id", "kind", "name", "enabled"} <= set(body["notification_rules"][0])
    assert body["recent_notifications"][0]["title"] == "AAPL cambió a BUY"

    app.dependency_overrides[get_repository] = lambda: None
    assert client.get("/api/telegram/status").status_code == 503


def test_put_telegram_rule_toggles_and_validates_id_and_body(
    client: TestClient,
) -> None:
    initial_rules = client.get("/api/telegram/status").json()["notification_rules"]
    assert initial_rules
    target = initial_rules[0]
    toggled_enabled = not target["enabled"]

    put_response = client.put(
        f"/api/telegram/rules/{target['id']}",
        json={"enabled": toggled_enabled},
    )
    assert put_response.status_code == 200
    updated = put_response.json()
    assert updated == {
        "id": target["id"],
        "kind": target["kind"],
        "name": target["name"],
        "enabled": toggled_enabled,
    }

    refetched = {
        rule["id"]: rule for rule in client.get("/api/telegram/status").json()["notification_rules"]
    }
    assert refetched[target["id"]]["enabled"] is toggled_enabled

    missing_uuid = client.put(
        "/api/telegram/rules/00000000-0000-0000-0000-000000000000",
        json={"enabled": True},
    )
    assert missing_uuid.status_code == 404
    assert "No se encontró" in missing_uuid.json()["detail"]

    invalid_id = client.put(
        "/api/telegram/rules/not-a-valid-uuid",
        json={"enabled": False},
    )
    assert invalid_id.status_code == 404
    assert "No se encontró" in invalid_id.json()["detail"]

    assert client.put(f"/api/telegram/rules/{target['id']}", json={}).status_code == 422
    assert client.put(f"/api/telegram/rules/{target['id']}", json={"enabled": "si"}).status_code == 422


def test_browser_preflight_allows_the_rule_toggle_method(client: TestClient) -> None:
    response = client.options(
        "/api/telegram/rules/00000000-0000-0000-0000-000000000000",
        headers={"Origin": "http://127.0.0.1:47319", "Access-Control-Request-Method": "PUT"},
    )

    assert response.status_code == 200
    assert "PUT" in response.headers["access-control-allow-methods"]


def test_news_grouping_and_article_url_filtering() -> None:
    from api.services.dashboard import build_news_response, filter_article_url, group_news_rows

    assert filter_article_url("https://finnhub.io/api/news?id=123") is None
    assert filter_article_url("https://www.finnhub.io/api/v1/news?id=456") is None
    assert filter_article_url("javascript:alert(1)") is None
    assert filter_article_url("https://reuters.com/article/1") == "https://reuters.com/article/1"

    t_old = datetime(2026, 12, 18, 10, 0, tzinfo=UTC)
    t_new = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)
    rows = [
        {
            "ticker": "AAPL",
            "headline": "Apple  Beats   Expectations",
            "source": "finnhub",
            "url": "https://finnhub.io/api/news?id=999",
            "published_at": t_new,
            "sentiment_score": 0.8,
            "sentiment_label": "positive",
        },
        {
            "ticker": "MSFT",
            "headline": "apple beats expectations",
            "source": "Reuters",
            "url": "https://reuters.com/apple-beats",
            "published_at": t_old,
            "sentiment_score": -0.5,
            "sentiment_label": "negative",
        },
        {
            "ticker": "NVDA",
            "headline": "Only API link item",
            "source": "finnhub",
            "url": "https://finnhub.io/api/news?id=1000",
            "published_at": t_old,
            "sentiment_score": None,
            "sentiment_label": None,
        },
    ]

    grouped = group_news_rows(rows)
    assert len(grouped) == 2
    first, second = grouped
    assert first["sources"] == ["finnhub", "Reuters"]
    assert first["tickers"] == ["AAPL", "MSFT"]
    assert first["url"] == "https://reuters.com/apple-beats"
    assert first["sentiment_label"] == "positive"
    assert second["url"] is None

    response = build_news_response(
        rows,
        {"window_days": 7, "positive": 1, "neutral": 0, "negative": 1, "unscored": 1, "total": 3},
        table_has_rows=True,
        normalized_ticker=None,
        finnhub_configured=True,
        now=t_new,
        limit=1,
    )
    assert len(response["items"]) == 1
    assert response["items"][0]["sources"] == ["finnhub", "Reuters"]


def test_news_endpoint_groups_duplicate_headlines_and_strips_finnhub_api_url(
    client: TestClient, db_connection: psycopg.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    msft = _insert_asset(db_connection, "MSFT", "Microsoft", "stock")
    now = datetime.now(tz=UTC)
    db_connection.execute(
        "INSERT INTO news_headlines "
        "(asset_id, source, headline, published_at, url, sentiment_score, sentiment_label) VALUES "
        "(%s, 'finnhub', 'Shared  Market Headline', %s, 'https://finnhub.io/api/news?id=1', 0.6, 'positive'), "
        "(%s, 'Bloomberg', 'shared market headline', %s, 'https://bloomberg.com/shared', -0.3, 'negative')",
        (aapl, now - timedelta(hours=1), msft, now - timedelta(hours=2)),
    )
    monkeypatch.setenv("FINNHUB_API_KEY", "dummy-key")

    body = client.get("/api/news", params={"limit": 5}).json()
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["sources"] == ["finnhub", "Bloomberg"]
    assert item["url"] == "https://bloomberg.com/shared"
    assert "finnhub.io/api/" not in str(item["url"])
