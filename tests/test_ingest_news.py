from __future__ import annotations

import json
from datetime import UTC, date, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pandas as pd
import psycopg
import pytest

from brain.llm.client import GeminiClient
from brain.llm.config import GeminiConfig, ModelSpec
from brain.llm.repository import LlmRepository
from collector.local_repository import LocalPostgresRepository
from collector.news_repository import NewsRepository
from collector.providers.finnhub_news_provider import NewsHeadline
from ops.ingest_news import ingest_news, main, parse_args, run_ingest_news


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

    first = ingest_news(
        repository,
        news_repo,
        ["AAPL", "MSFT", "NOASSET"],
        provider=provider,
        lookback_days=3,
        today=date(2026, 11, 28),
    )
    assert first == {
        "status": "partial",
        "tickers": 3,
        "upserted": 2,
        "skipped": 1,
        "errors": [{"ticker": "MSFT", "error": "finnhub_rate_limited"}],
    }
    assert provider.calls[0] == ("AAPL", date(2026, 11, 25), date(2026, 11, 28))

    second = ingest_news(repository, news_repo, ["AAPL"], provider=provider, lookback_days=3, today=date(2026, 11, 28))
    assert second == {"status": "ok", "tickers": 1, "upserted": 2, "skipped": 0, "errors": []}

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
    assert (
        stdout_report["tickers"],
        stdout_report["upserted"],
        stdout_report["skipped"],
        stdout_report["errors"],
    ) == (2, 0, 2, [])

    direct = ingest_news(repository, NewsRepository(connection=db_connection), ["AAPL"])
    assert direct["status"] == "skipped"


class _FakeDecisionSdk:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []
        self.decisions = SimpleNamespace(create=self._create)

    def _create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        answers = {
            q_id: SimpleNamespace(
                choice="positive",
                probabilities={"negative": 0.1, "neutral": 0.2, "positive": 0.7},
                confidence=0.7,
            )
            for q_id in kwargs["questions"]
        }
        return SimpleNamespace(
            answers=answers,
            usage=SimpleNamespace(total_input_tokens=100, total_output_tokens=20),
        )


def test_run_ingest_news_scores_newest_first_and_skips_gracefully_on_budget_or_missing_key(
    db_connection: psycopg.Connection,
    repository: LocalPostgresRepository,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    aapl_id = repository.get_or_create_asset("AAPL", "Apple", "stock")
    news_repo = NewsRepository(connection=db_connection)
    llm_repo = LlmRepository(connection=db_connection)

    headlines = [
        NewsHeadline("AAPL", "finnhub", "Older headline", datetime(2026, 11, 26, 10, 0, tzinfo=UTC)),
        NewsHeadline("AAPL", "finnhub", "Middle headline", datetime(2026, 11, 27, 10, 0, tzinfo=UTC)),
        NewsHeadline("AAPL", "finnhub", "Newest headline", datetime(2026, 11, 28, 10, 0, tzinfo=UTC)),
    ]
    provider = _FakeProvider({"AAPL": {"ok": True, "headlines": headlines}})

    # Missing GEMINI_API_KEY -> ingestion succeeds, scoring skipped
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res_no_key = run_ingest_news(
        repository, news_repo, ["AAPL"], provider=provider, today=date(2026, 11, 28)
    )
    assert res_no_key["status"] == "ok"
    assert res_no_key["upserted"] == 3
    assert res_no_key["scoring"] == "skipped"
    assert "GEMINI_API_KEY" in res_no_key["scoring_reason"]

    # --no-score equivalent -> skipped without calling Gemini
    sdk = _FakeDecisionSdk()
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk)
    res_disabled = run_ingest_news(
        repository, news_repo, ["AAPL"], provider=provider, llm_client=client, no_score=True, today=date(2026, 11, 28)
    )
    assert res_disabled["scoring"] == "skipped"
    assert sdk.calls == []

    # Score with --score-limit=2 -> scores the 2 newest headlines only
    res_limited = run_ingest_news(
        repository, news_repo, ["AAPL"], provider=provider, llm_client=client, score_limit=2, today=date(2026, 11, 28)
    )
    assert res_limited["status"] == "ok"
    assert res_limited["scoring"] == "ok"
    assert res_limited["scored"] == 2
    stored = news_repo.get_news_headlines(aapl_id).set_index("headline")
    assert stored.loc["Newest headline", "sentiment_label"] == "positive"
    assert stored.loc["Middle headline", "sentiment_label"] == "positive"
    assert pd.isna(stored.loc["Older headline", "sentiment_label"])

    # Exhausted budget -> ingestion still succeeds, scoring skipped gracefully
    capped_client = GeminiClient(
        config=GeminiConfig(
            api_key="test-key",
            models=(ModelSpec("decisions", "gemini-decision-1", daily_budget=1, rpm=200),),
        ),
        repository=llm_repo,
        sdk_client=sdk,
    )
    res_budget = run_ingest_news(
        repository, news_repo, ["AAPL"], provider=provider, llm_client=capped_client, today=date(2026, 11, 28)
    )
    assert res_budget["status"] == "ok"
    assert res_budget["scoring"] == "skipped"
    assert "budget_exhausted" in res_budget["scoring_reason"]
    assert pd.isna(stored.loc["Older headline", "sentiment_label"])

    parsed = parse_args(["--score-limit", "500", "--no-score"])
    assert (parsed.score_limit, parsed.no_score) == (500, True)
