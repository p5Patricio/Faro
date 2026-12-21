from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.llm import GeminiClient, GeminiConfig, LlmRepository, ModelSpec
from brain.llm.digest import (
    DIGEST_KIND,
    DIGEST_PROMPT_VERSION,
    generate_news_digest,
    round_window_end_to_hour,
)
from collector.local_repository import LocalPostgresRepository
from ops import news_digest as news_digest_cli


class _FakeSdk:
    def __init__(self, responses: list[str]) -> None:
        self.calls: list[dict[str, Any]] = []
        self._responses = list(responses)
        self.interactions = SimpleNamespace(create=self._create)

    def _create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        text = self._responses.pop(0)
        if isinstance(text, BaseException):
            raise text
        return SimpleNamespace(
            output_text=text,
            usage=SimpleNamespace(total_input_tokens=200, total_output_tokens=90),
        )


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


def _insert_asset(conn: psycopg.Connection, ticker: str, name: str, asset_class: str) -> str:
    row = conn.execute(
        "INSERT INTO assets (ticker, name, asset_class) VALUES (%s, %s, %s) RETURNING id",
        (ticker, name, asset_class),
    ).fetchone()
    return str(row[0])


def _sample_digest_json() -> str:
    return json.dumps(
        {
            "summary_es": (
                "Las acciones tecnológicas lideran la sesión tras reportes trimestrales sólidos. "
                "El mercado sigue atento a los datos de inflación en Estados Unidos. "
                "El tono general permanece moderadamente positivo."
            ),
            "themes": [{"title_es": "Resultados tecnológicos", "tickers": ["AAPL", "MSFT"], "sentiment": "positive"}],
            "notable": [
                {
                    "ticker": "AAPL",
                    "headline": "Apple supera ingresos esperados",
                    "why_es": "Refuerza el impulso del sector tecnológico.",
                }
            ],
        },
        ensure_ascii=False,
    )


def test_news_digest_fallback_window_idempotency_and_skip_paths(
    repository: LocalPostgresRepository,
    llm_repo: LlmRepository,
    db_connection: psycopg.Connection,
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    db_connection.execute("DELETE FROM llm_outputs")
    now = datetime(2026, 11, 28, 15, 22, tzinfo=UTC)

    # Empty headlines -> skipped without calling Gemini
    sdk_empty = _FakeSdk([])
    client_empty = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk_empty)
    empty_res = generate_news_digest(repository, llm_repo, client_empty, now=now)
    assert (empty_res["status"], empty_res["reason"]) == ("skipped", "no_headlines")
    assert not sdk_empty.calls

    # 2 headlines in 2h (<5) triggers 24h fallback and includes source + sentiment in prompt
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    db_connection.execute(
        "INSERT INTO news_headlines (asset_id, source, headline, published_at, sentiment_label) VALUES "
        "(%s, 'Reuters', 'Apple supera ingresos esperados', %s, 'positive'), "
        "(%s, 'Bloomberg', 'Demanda estable en servicios', %s, NULL)",
        (aapl, now - timedelta(minutes=30), aapl, now - timedelta(hours=8)),
    )
    sdk = _FakeSdk([_sample_digest_json()])
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=llm_repo, sdk_client=sdk)

    first = generate_news_digest(repository, llm_repo, client, now=now)
    assert first["status"] == "ok"
    assert first["window_hours"] == 24
    assert first["headlines_count"] == 2
    assert first["as_of"] == round_window_end_to_hour(now).isoformat()
    prompt_text = sdk.calls[0]["input"]
    assert "Reuters" in prompt_text and "sentimiento: positive" in prompt_text
    assert "Demanda estable en servicios" in prompt_text

    # Re-run within the same rounded hour -> skipped without calling Gemini again
    second = generate_news_digest(repository, llm_repo, client, now=now + timedelta(minutes=25))
    assert (second["status"], second["reason"]) == ("skipped", "already_exists")
    assert len(sdk.calls) == 1

    # Budget exhausted on a new hour window -> skipped gracefully
    tight_cfg = GeminiConfig(
        api_key="test-key",
        models=(ModelSpec("digest", "gemini-3.8-flash", daily_budget=1, rpm=5),),
    )
    tight_client = GeminiClient(config=tight_cfg, repository=llm_repo, sdk_client=_FakeSdk([_sample_digest_json()]))
    budget_res = generate_news_digest(repository, llm_repo, tight_client, now=now + timedelta(hours=2))
    assert (budget_res["status"], budget_res["reason"]) == ("skipped", "budget_exceeded")


def test_ai_endpoints_and_cli_skip_when_unconfigured(
    api_client: TestClient,
    llm_repo: LlmRepository,
    db_connection: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    db_connection.execute("DELETE FROM llm_outputs")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    # CLI graceful skip when unconfigured
    assert news_digest_cli.main([]) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "skipped"

    # Endpoints empty + unconfigured
    for path in ("/api/ai/news-digest",):
        body = api_client.get(path).json()
        assert body["data_sufficient"] is False
        assert "GEMINI_API_KEY" in body["reason"]
        assert body["payload"] is None

    secret = "AIza-fake-secret-digest-analysis"
    monkeypatch.setenv("GEMINI_API_KEY", secret)
    empty_configured = api_client.get("/api/ai/news-digest").json()
    assert empty_configured["data_sufficient"] is False
    assert "07:15" in empty_configured["reason"]

    llm_repo.insert_output(
        kind=DIGEST_KIND,
        subject=None,
        as_of=datetime(2026, 11, 28, 13, 0, tzinfo=UTC),
        model="gemini-3.8-flash",
        prompt_version=DIGEST_PROMPT_VERSION,
        payload=json.loads(_sample_digest_json()),
    )
    digest_resp = api_client.get("/api/ai/news-digest")
    assert digest_resp.status_code == 200 and secret not in digest_resp.text
    digest_body = digest_resp.json()
    assert digest_body["data_sufficient"] is True
    assert digest_body["model"] == "gemini-3.8-flash"
    assert set(digest_body) == {"data_sufficient", "reason", "model", "generated_at", "as_of", "payload"}
