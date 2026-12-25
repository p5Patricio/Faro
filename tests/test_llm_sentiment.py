from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest

from brain.llm.client import BudgetExceeded, GeminiClient
from brain.llm.config import GeminiConfig, ModelSpec
from brain.llm.repository import LlmRepository
from brain.llm.sentiment import (
    MAX_QUESTIONS_PER_REQUEST,
    chunk_headlines,
    estimate_headline_tokens,
    parse_decision_answer,
    score_headlines,
)
from brain.materialize_sentiment import _score_pending_headlines
from collector.local_repository import LocalPostgresRepository
from collector.news_repository import NewsRepository
from collector.providers.finnhub_news_provider import NewsHeadline


class _FakeDecisionSdk:
    def __init__(self, responder: Any = None) -> None:
        self.calls: list[dict[str, Any]] = []
        self._responder = responder
        self.decisions = SimpleNamespace(create=self._create)

    def _create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        if self._responder is not None:
            return self._responder(kwargs)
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
            usage=SimpleNamespace(total_input_tokens=150, total_output_tokens=25),
        )


def test_chunking_respects_question_and_token_caps() -> None:
    many_rows = [{"id": i, "ticker": "AAPL", "headline": "Short headline"} for i in range(1, 851)]
    # 850 rows at <= 400 per chunk -> 3 chunks (400, 400, 50)
    sdk = _FakeDecisionSdk()
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), sdk_client=sdk)
    scored = score_headlines(many_rows, client, max_tokens_per_request=100_000, max_tokens_per_minute=0)

    assert len(scored) == 850
    assert [len(call["questions"]) for call in sdk.calls] == [400, 400, 50]
    assert all(len(call["questions"]) <= MAX_QUESTIONS_PER_REQUEST for call in sdk.calls)

    # By default the token cap wins: a full request of short headlines measured
    # 140 tokens each, so 400 of them would break the 50,000 tokens a minute.
    default_chunks = chunk_headlines([SimpleNamespace(**row) for row in many_rows])
    assert max(len(chunk) for chunk in default_chunks) * 140 < 50_000 / 2 + 1_000

    # Long headlines (~6,000 words each -> ~9,715 est tokens) must split well below 400 questions
    now_box = [100.0]

    def fake_sleep(seconds: float) -> None:
        now_box[0] += seconds

    long_text = " ".join(["earnings"] * 6000)
    long_rows = [{"id": i, "ticker": "MSFT", "headline": long_text} for i in range(1, 8)]
    long_sdk = _FakeDecisionSdk()
    long_client = GeminiClient(
        config=GeminiConfig(api_key="test-key"),
        sdk_client=long_sdk,
        clock=lambda: now_box[0],
        sleeper=fake_sleep,
    )
    score_headlines(long_rows, long_client)

    assert len(long_sdk.calls) >= 2
    for call in long_sdk.calls:
        assert len(call["questions"]) <= 4


def test_tpm_pacing_sleeps_when_rolling_minute_exceeds_limit() -> None:
    now_box = [100.0]
    sleeps: list[float] = []

    def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        now_box[0] += seconds

    long_text = " ".join(["market"] * 2000)
    # Each row ~ 2002 * 1.6 + 115 = 3320 tokens -> 10 rows ~ 33,200 tokens
    rows = [{"id": i, "ticker": "NVDA", "headline": long_text} for i in range(1, 21)]
    chunks = chunk_headlines(
        rows_norm := [
            SimpleNamespace(id=r["id"], ticker=r["ticker"], headline=r["headline"]) for r in rows
        ],
        max_questions=10,
        max_tokens=35_000,
    )
    assert len(chunks) == 2
    assert sum(estimate_headline_tokens(r) for r in rows_norm[:10]) > 25_000

    sdk = _FakeDecisionSdk()
    client = GeminiClient(
        config=GeminiConfig(api_key="test-key"),
        sdk_client=sdk,
        clock=lambda: now_box[0],
        sleeper=fake_sleep,
    )
    scored = score_headlines(rows, client, max_questions_per_request=10, max_tokens_per_request=35_000)

    assert len(scored) == 20
    assert sleeps == [pytest.approx(60.0)]


def test_labels_and_score_math_english_spanish_and_audit_log(
    db_connection: psycopg.Connection,
) -> None:
    llm_repo = LlmRepository(connection=db_connection)

    def responder(kwargs: dict[str, Any]) -> Any:
        assert kwargs["model"] == "models/gemini-decision-2"
        assert "[h1] (AAPL) Beats Q4 guidance" in kwargs["input"]
        assert "[h2] (WALMEX.MX) Ventas caen en octubre" in kwargs["input"]
        return SimpleNamespace(
            answers={
                "h1_sentiment": SimpleNamespace(
                    choice="positive",
                    probabilities={"negative": 0.05, "neutral": 0.15, "positive": 0.80},
                    confidence=0.80,
                ),
                "h2_sentiment": SimpleNamespace(
                    choice="negative",
                    probabilities={"negative": 0.70, "neutral": 0.20, "positive": 0.10},
                    confidence=0.70,
                ),
                "h3_sentiment": SimpleNamespace(
                    choice="neutral",
                    probabilities={"negative": 0.15, "neutral": 0.60, "positive": 0.25},
                    confidence=0.60,
                ),
            },
            usage=SimpleNamespace(total_input_tokens=320, total_output_tokens=30),
        )

    sdk = _FakeDecisionSdk(responder=responder)
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk)
    rows = [
        {"id": 1, "ticker": "AAPL", "headline": "Beats Q4 guidance"},
        {"id": 2, "ticker": "WALMEX.MX", "headline": "Ventas caen en octubre"},
        {"id": 3, "ticker": "MSFT", "headline": "Announces board meeting date"},
    ]

    scored = score_headlines(rows, client)
    assert scored == [
        {"id": 1, "sentiment_score": pytest.approx(0.75), "sentiment_label": "positive"},
        {"id": 2, "sentiment_score": pytest.approx(-0.60), "sentiment_label": "negative"},
        {"id": 3, "sentiment_score": pytest.approx(0.10), "sentiment_label": "neutral"},
    ]
    # Model provenance is recorded in llm_calls (news_headlines has no scorer column).
    call_row = db_connection.execute(
        "SELECT model, kind, status, input_tokens FROM llm_calls ORDER BY called_at DESC LIMIT 1"
    ).fetchone()
    assert call_row == ("gemini-decision-2", "headline_sentiment", "ok", 320)

    # Fallback without probabilities dict uses choice + confidence.
    assert parse_decision_answer({"choice": "negative", "confidence": 0.65}) == ("negative", -0.65)


def test_budget_exhausted_raises_budget_exceeded_without_sdk_call(
    db_connection: psycopg.Connection,
) -> None:
    llm_repo = LlmRepository(connection=db_connection)
    llm_repo.insert_call(model="gemini-decision-2", kind="headline_sentiment", status="ok")
    cfg = GeminiConfig(
        api_key="test-key",
        models=(ModelSpec("decisions", "gemini-decision-2", daily_budget=1, rpm=200),),
    )
    sdk = _FakeDecisionSdk()
    client = GeminiClient(config=cfg, repository=llm_repo, sdk_client=sdk)

    with pytest.raises(BudgetExceeded):
        score_headlines([{"id": 1, "ticker": "AAPL", "headline": "Test"}], client)
    assert sdk.calls == []


def test_existing_scores_are_never_overwritten_by_gemini_or_finbert(
    db_connection: psycopg.Connection, repository: LocalPostgresRepository
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    asset_id = repository.get_or_create_asset("AAPL", "Apple", "stock")
    news_repo = NewsRepository(connection=db_connection)
    news_repo.upsert_news_headlines(
        asset_id,
        [
            NewsHeadline("AAPL", "finnhub", "Already Gemini", datetime(2026, 11, 27, 10, 0, tzinfo=UTC)),
            NewsHeadline("AAPL", "finnhub", "Already FinBERT", datetime(2026, 11, 28, 10, 0, tzinfo=UTC)),
            NewsHeadline("AAPL", "finnhub", "Still NULL", datetime(2026, 11, 28, 12, 0, tzinfo=UTC)),
        ],
    )
    stored = news_repo.get_news_headlines(asset_id)
    id_gemini = int(stored.loc[stored["headline"] == "Already Gemini", "id"].iloc[0])
    id_finbert = int(stored.loc[stored["headline"] == "Already FinBERT", "id"].iloc[0])
    id_null = int(stored.loc[stored["headline"] == "Still NULL", "id"].iloc[0])

    # Pre-populate Gemini and FinBERT rows
    assert news_repo.update_sentiment_scores([
        {"id": id_gemini, "sentiment_score": 0.42, "sentiment_label": "positive"},
        {"id": id_finbert, "sentiment_score": -0.90, "sentiment_label": "negative"},
    ]) == 2

    # Attempting direct overwrite on already-scored rows is a SQL no-op
    assert news_repo.update_sentiment_scores([
        {"id": id_gemini, "sentiment_score": -0.99, "sentiment_label": "negative"},
        {"id": id_finbert, "sentiment_score": 0.99, "sentiment_label": "positive"},
    ]) == 0

    # Gemini unscored query only returns the NULL row
    pending_gemini = news_repo.get_unscored_headlines(limit=10)
    assert [r["id"] for r in pending_gemini] == [id_null]

    # FinBERT fallback path only scores the NULL row and leaves Gemini/FinBERT intact
    scored_by_finbert = _score_pending_headlines(
        news_repo,
        asset_id,
        scorer=lambda texts: [{"label": "Neutral", "score": 0.8} for _ in texts],
    )
    assert scored_by_finbert == 1

    final = news_repo.get_news_headlines(asset_id).set_index("id")
    assert final.loc[id_gemini, "sentiment_score"] == pytest.approx(0.42)
    assert final.loc[id_finbert, "sentiment_score"] == pytest.approx(-0.90)
    assert final.loc[id_null, "sentiment_score"] == pytest.approx(0.0)
    assert news_repo.get_unscored_headlines(limit=10) == []
