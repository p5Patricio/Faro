from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from api.main import app, get_repository
from brain.llm import (
    BUDGET_TIMEZONE,
    BudgetExceeded,
    GeminiCallFailed,
    GeminiClient,
    GeminiConfig,
    GeminiNotConfigured,
    LlmRepository,
    ModelSpec,
    budget_window_bounds,
)
from collector.local_repository import LocalPostgresRepository


class _DigestSample(BaseModel):
    headline: str
    score: int


class _FakeHttpError(RuntimeError):
    def __init__(self, message: str, status_code: int) -> None:
        super().__init__(message)
        self.status_code = status_code


class _FakeSdk:
    def __init__(
        self,
        *,
        interaction_results: list[Any] | None = None,
        decision_result: Any = None,
        embed_result: Any = None,
    ) -> None:
        self.interaction_calls: list[dict[str, Any]] = []
        self.decision_calls: list[dict[str, Any]] = []
        self.embed_calls: list[dict[str, Any]] = []
        self._interaction_results = list(interaction_results or [])
        self._decision_result = decision_result
        self._embed_result = embed_result
        self.interactions = SimpleNamespace(create=self._create_interaction)
        self.decisions = SimpleNamespace(create=self._create_decision)
        self.models = SimpleNamespace(embed_content=self._embed_content)

    def _create_interaction(self, **kwargs: Any) -> Any:
        self.interaction_calls.append(kwargs)
        result = self._interaction_results.pop(0)
        if isinstance(result, BaseException):
            raise result
        return result

    def _create_decision(self, **kwargs: Any) -> Any:
        self.decision_calls.append(kwargs)
        return self._decision_result

    def _embed_content(self, **kwargs: Any) -> Any:
        self.embed_calls.append(kwargs)
        return self._embed_result


@pytest.fixture()
def llm_repo(db_connection: psycopg.Connection) -> LlmRepository:
    return LlmRepository(connection=db_connection)


@pytest.fixture()
def api_client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _ok_interaction(text: str, inp: int = 120, out: int = 45) -> SimpleNamespace:
    return SimpleNamespace(
        output_text=text,
        usage=SimpleNamespace(total_input_tokens=inp, total_output_tokens=out),
    )


def test_not_configured_raises_gemini_not_configured() -> None:
    sdk = _FakeSdk()
    client = GeminiClient(config=GeminiConfig(api_key=None), sdk_client=sdk)

    with pytest.raises(GeminiNotConfigured):
        client.generate_json("gemini-3.8-flash", "hi", _DigestSample, "digest")
    with pytest.raises(GeminiNotConfigured):
        client.decide("gemini-decision-1", "hi", {"q1": {}}, "sentiment")
    with pytest.raises(GeminiNotConfigured):
        client.embed(["hello"], "news_embed")
    assert not sdk.interaction_calls and not sdk.decision_calls and not sdk.embed_calls


def test_generate_json_validates_schema_and_records_ok_with_tokens(
    llm_repo: LlmRepository, db_connection: psycopg.Connection
) -> None:
    sdk = _FakeSdk(interaction_results=[_ok_interaction('{"headline": "Fed holds", "score": 2}', 120, 45)])
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk)

    result = client.generate_json("gemini-3.8-flash", "Summarize headlines", _DigestSample, "news_digest")

    assert result == _DigestSample(headline="Fed holds", score=2)
    req = sdk.interaction_calls[0]
    assert req["response_format"]["mime_type"] == "application/json"
    assert req["response_format"]["schema"] == _DigestSample.model_json_schema()
    row = db_connection.execute(
        "SELECT model, kind, status, input_tokens, output_tokens, error FROM llm_calls"
    ).fetchone()
    assert row == ("gemini-3.8-flash", "news_digest", "ok", 120, 45, None)


def test_budget_guard_stops_at_budget_and_records_skipped_budget(
    llm_repo: LlmRepository, db_connection: psycopg.Connection
) -> None:
    cfg = GeminiConfig(
        api_key="test-key",
        models=(ModelSpec("digest", "gemini-3.8-flash", daily_budget=1, rpm=5),),
    )
    sdk = _FakeSdk(interaction_results=[_ok_interaction('{"headline": "A", "score": 1}')])
    client = GeminiClient(config=cfg, repository=llm_repo, sdk_client=sdk)

    client.generate_json("gemini-3.8-flash", "First", _DigestSample, "news_digest")
    with pytest.raises(BudgetExceeded) as exc_info:
        client.generate_json("gemini-3.8-flash", "Second", _DigestSample, "news_digest")

    assert (exc_info.value.model, exc_info.value.used, exc_info.value.budget) == ("gemini-3.8-flash", 1, 1)
    assert len(sdk.interaction_calls) == 1
    statuses = [
        r[0] for r in db_connection.execute("SELECT status FROM llm_calls ORDER BY called_at, id").fetchall()
    ]
    assert statuses == ["ok", "skipped_budget"]
    assert llm_repo.count_calls_today("gemini-3.8-flash") == 1


def test_retries_once_on_429_and_records_sanitized_error_on_failure(
    llm_repo: LlmRepository, db_connection: psycopg.Connection
) -> None:
    secret = "fake-secret-token-999"
    sleeps: list[float] = []
    sdk = _FakeSdk(
        interaction_results=[
            _FakeHttpError("rate limited", 429),
            _ok_interaction('{"headline": "Recovered", "score": 5}', 80, 20),
            _FakeHttpError(f"upstream failed with {secret}", 503),
            _FakeHttpError(f"upstream failed again with {secret}", 503),
        ]
    )
    client = GeminiClient(
        config=GeminiConfig(api_key=secret),
        repository=llm_repo,
        sdk_client=sdk,
        sleeper=sleeps.append,
        retry_backoff_seconds=0.5,
    )

    recovered = client.generate_json("gemini-4-hydrogen", "Prompt 1", _DigestSample, "analysis")
    assert recovered.headline == "Recovered"

    with pytest.raises(GeminiCallFailed) as exc_info:
        client.generate_json("gemini-4-hydrogen", "Prompt 2", _DigestSample, "analysis")
    assert exc_info.value.status_code == 503
    assert secret not in str(exc_info.value)
    assert sleeps == [0.5, 0.5]

    rows = db_connection.execute("SELECT status, error FROM llm_calls ORDER BY called_at, id").fetchall()
    assert rows[0] == ("ok", None)
    assert rows[1][0] == "error" and secret not in (rows[1][1] or "")


def test_decide_embed_and_output_restatement(llm_repo: LlmRepository) -> None:
    sdk = _FakeSdk(
        decision_result=SimpleNamespace(
            answers={"h1": {"choice": "positive"}},
            usage=SimpleNamespace(total_input_tokens=437, total_output_tokens=12),
        ),
        embed_result=SimpleNamespace(
            embeddings=[SimpleNamespace(values=[0.1, 0.2])],
            usage_metadata=SimpleNamespace(prompt_token_count=9, response_token_count=None),
        ),
    )
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk)

    answers = client.decide("gemini-decision-1", "Earnings beat", {"h1": {"type": "choice"}}, "sentiment")
    vectors = client.embed(["Earnings beat"], "news_embed")

    assert answers == {"h1": {"choice": "positive"}}
    assert sdk.decision_calls[0]["model"] == "models/gemini-decision-1"
    assert vectors == [[0.1, 0.2]]
    assert llm_repo.count_calls_today("gemini-decision-1") == 1
    assert llm_repo.count_calls_today("gemini-embedding-2") == 1

    ts = datetime(2026, 11, 28, 12, 0, tzinfo=UTC)
    first = llm_repo.insert_output(
        kind="news_digest", subject=None, as_of=ts, model="gemini-3.8-flash", prompt_version="v1", payload={"n": 1}
    )
    dup = llm_repo.insert_output(
        kind="news_digest", subject=None, as_of=ts, model="gemini-3.8-flash", prompt_version="v1", payload={"n": 99}
    )
    restated = llm_repo.insert_output(
        kind="news_digest", subject=None, as_of=ts, model="gemini-3.8-flash", prompt_version="v2", payload={"n": 2}
    )
    assert first is not None and dup is None and restated is not None
    latest = llm_repo.get_latest_output("news_digest")
    assert latest is not None and latest["prompt_version"] == "v2" and latest["payload"] == {"n": 2}


def test_pacific_window_and_rpm_pacing() -> None:
    # 07:59 UTC in November (PST = UTC-8) is still 23:59 of the previous Pacific day.
    before_midnight = datetime(2026, 11, 28, 7, 59, tzinfo=UTC)
    after_midnight = datetime(2026, 11, 28, 8, 0, tzinfo=UTC)
    assert budget_window_bounds(before_midnight)[0].date().isoformat() == "2026-11-27"
    assert budget_window_bounds(after_midnight)[0].date().isoformat() == "2026-11-28"

    now_box = [100.0]
    sleeps: list[float] = []

    def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        now_box[0] += seconds

    cfg = GeminiConfig(api_key="test-key", models=(ModelSpec("digest", "gemini-3.8-flash", 15, rpm=1),))
    sdk = _FakeSdk(
        interaction_results=[
            _ok_interaction('{"headline": "A", "score": 1}'),
            _ok_interaction('{"headline": "B", "score": 2}'),
        ]
    )
    client = GeminiClient(config=cfg, sdk_client=sdk, clock=lambda: now_box[0], sleeper=fake_sleep)
    client.generate_json("gemini-3.8-flash", "1", _DigestSample, "digest")
    now_box[0] += 10.0
    client.generate_json("gemini-3.8-flash", "2", _DigestSample, "digest")
    assert sleeps == [50.0]


def test_ai_status_shape_never_exposes_key_and_degrades_before_migration(
    api_client: TestClient, llm_repo: LlmRepository, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = "AIza-fake-never-expose-12345"
    monkeypatch.setenv("GEMINI_API_KEY", secret)
    llm_repo.insert_call(
        model="gemini-4-hydrogen", kind="daily_analysis", status="ok", input_tokens=10, output_tokens=5
    )
    llm_repo.insert_call(model="gemini-4-hydrogen", kind="daily_analysis", status="skipped_budget")

    response = api_client.get("/api/ai/status")
    assert response.status_code == 200
    assert secret not in response.text
    body = response.json()
    assert body["configured"] is True
    assert body["window_timezone"] == BUDGET_TIMEZONE
    by_role = {item["role"]: item for item in body["models"]}
    assert set(by_role) == {"analysis", "digest", "decisions", "embedding"}
    assert by_role["analysis"] == {
        "role": "analysis",
        "model": "gemini-4-hydrogen",
        "used_today": 1,
        "budget": 15,
        "rpm": 5,
    }

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert api_client.get("/api/ai/status").json()["configured"] is False

    monkeypatch.setattr(LlmRepository, "tables_exist", lambda self: False)
    missing = api_client.get("/api/ai/status")
    assert missing.status_code == 503
    assert "0019" in missing.json()["detail"]


def test_default_retries_wait_10_30_90_seconds_on_high_demand(llm_repo: LlmRepository) -> None:
    sleeps: list[float] = []
    sdk = _FakeSdk(
        interaction_results=[
            _FakeHttpError("high demand", 503),
            _FakeHttpError("high demand", 503),
            _FakeHttpError("high demand", 503),
            _ok_interaction('{"headline": "Third retry", "score": 1}'),
        ]
    )
    client = GeminiClient(
        config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk, sleeper=sleeps.append
    )

    result = client.generate_json("gemini-4-hydrogen", "Prompt", _DigestSample, "analysis")

    assert result.headline == "Third retry"
    assert sleeps == [10.0, 30.0, 90.0]
    assert llm_repo.count_calls_today("gemini-4-hydrogen") == 1
