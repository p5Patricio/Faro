from __future__ import annotations

import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import psycopg
import pytest

from collector.local_repository import LocalPostgresRepository
from collector.news_repository import NewsRepository
from collector.providers.finnhub_news_provider import NewsHeadline
from ops.ingest_news import ingest_news, main


class _FakeProvider:
    def __init__(self, responses: dict[str, dict[str, Any]]) -> None:
        self.responses = responses
        self.calls: list[tuple[str, date, date]] = []

    def fetch_company_news(self, ticker: str, start: date, end: date) -> dict[str, Any]:
        self.calls.append((ticker, start, end))
        return self.responses[ticker]


def test_ingest_news_upserts_idempotently_and_leaves_sentiment_null(
    db_connection: psycopg.Connection, repository: LocalPostgresRepository
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    aapl_id = repository.get_or_create_asset("AAPL", "Apple", "stock")
    repository.get_or_create_asset("MSFT", "Microsoft", "stock")
    news_repo = NewsRepository(connection=db_connection)

    headlines = [
        NewsHeadline("AAPL", "finnhub", "Apple launches new chip", datetime(2026, 11, 27, 14, 0, tzinfo=UTC), "S1", "https://example.test/1"),
        NewsHeadline("AAPL", "finnhub", "Apple beats guidance", datetime(2026, 11, 28, 9, 30, tzinfo=UTC), "S2", "https://example.test/2"),
    ]
    provider = _FakeProvider(
        {
            "AAPL": {"ok": True, "headlines": headlines},
            "MSFT": {"ok": False, "reason": "finnhub_rate_limited", "detail": "429"},
        }
    )

    first = ingest_news(repository, news_repo, ["AAPL", "MSFT", "NOASSET"], provider=provider, lookback_days=3, today=date(2026, 11, 28))
    assert first == {
        "status": "partial",
        "tickers": 3,
        "inserted": 2,
        "skipped": 1,
        "errors": [{"ticker": "MSFT", "error": "finnhub_rate_limited"}],
    }
    assert provider.calls[0] == ("AAPL", date(2026, 11, 25), date(2026, 11, 28))

    second = ingest_news(repository, news_repo, ["AAPL"], provider=provider, lookback_days=3, today=date(2026, 11, 28))
    assert second == {"status": "ok", "tickers": 1, "inserted": 2, "skipped": 0, "errors": []}

    stored = news_repo.get_news_headlines(aapl_id)
    assert len(stored) == 2
    assert stored["sentiment_score"].isna().all()
    assert stored["sentiment_label"].isna().all()


def test_ingest_news_missing_key_skips_and_cli_exits_zero(
    tmp_path: Path,
    db_connection: psycopg.Connection,
    repository: LocalPostgresRepository,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    targets = tmp_path / "targets.json"
    out_file = tmp_path / "report.json"
    targets.write_text(json.dumps(["AAPL", "MSFT"]), encoding="utf-8")

    exit_code = main(["--targets-file", str(targets), "--out", str(out_file)])
    assert exit_code == 0

    stdout_report = json.loads(capsys.readouterr().out)
    file_report = json.loads(out_file.read_text(encoding="utf-8"))
    assert stdout_report == file_report
    assert stdout_report["status"] == "skipped"
    assert (stdout_report["tickers"], stdout_report["inserted"], stdout_report["skipped"], stdout_report["errors"]) == (2, 0, 2, [])

    direct = ingest_news(repository, NewsRepository(connection=db_connection), ["AAPL"])
    assert direct["status"] == "skipped"
