from __future__ import annotations

import json
import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.llm import GeminiClient, GeminiConfig, LlmRepository
from brain.llm.daily_analysis import (
    DAILY_ANALYSIS_KIND,
    DAILY_ANALYSIS_PROMPT_VERSION,
    collect_public_analysis_inputs,
    generate_daily_analysis,
)
from brain.llm.digest import (
    DIGEST_KIND,
    DIGEST_PROMPT_VERSION,
)
from collector.local_repository import LocalPostgresRepository
from ops import daily_analysis as daily_analysis_cli

_PERSONAL_TABLE_RE = re.compile(r"\b(finance_|investment_|cfdi_|retention_)\w*", re.IGNORECASE)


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


class _SqlSpyCursor:
    def __init__(self, inner: Any, log: list[str]) -> None:
        self._inner = inner
        self._log = log

    def execute(self, query: Any, params: Any = None) -> Any:
        self._log.append(str(query))
        return self._inner.execute(query, params)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    def __enter__(self) -> _SqlSpyCursor:
        self._inner.__enter__()
        return self

    def __exit__(self, *exc: Any) -> Any:
        return self._inner.__exit__(*exc)


class _SqlSpyConnection:
    def __init__(self, conn: psycopg.Connection) -> None:
        self._conn = conn
        self.queries: list[str] = []

    def cursor(self, *args: Any, **kwargs: Any) -> _SqlSpyCursor:
        return _SqlSpyCursor(self._conn.cursor(*args, **kwargs), self.queries)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._conn, name)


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


def _sample_analysis_json() -> str:
    return json.dumps(
        {
            "headline_es": "Tecnología impulsa las señales de compra con cautela macro",
            "briefing_es": (
                "El modelo cuantitativo destaca señales de compra en tecnología frente a presión en energía.\n\n"
                "En el frente macroeconómico, la tasa real en México continúa en terreno positivo."
            ),
            "promising": [
                {
                    "ticker": "AAPL",
                    "thesis_es": "Señal cuantitativa BUY con respaldo en noticias recientes.",
                    "risks_es": "Sensibilidad a tasas de interés y valuación exigente.",
                    "model_signal": "BUY",
                    "model_confidence": 0.88,
                }
            ],
            "discard": [
                {
                    "ticker": "XOM",
                    "reason_es": "Señal cuantitativa SELL con debilidad relativa.",
                    "model_signal": "SELL",
                    "model_confidence": 0.76,
                }
            ],
            "macro_view_es": "Inflación en México en 4.20% y Cetes 364d en 10.50%, tasa real de 6.05%.",
            "watch_list": [{"ticker": "BTC-USD", "why_es": "Repunte semanal de doble dígito."}],
            "disclaimer_es": "Contenido informativo generado por IA; no es asesoría de inversión.",
        },
        ensure_ascii=False,
    )


def test_daily_analysis_queries_only_public_tables_and_saves_once_per_day(
    db_connection: psycopg.Connection,
) -> None:
    for table in ("predictions", "macro_observations", "llm_outputs"):
        db_connection.execute(f"DELETE FROM {table}")

    # Seed personal data that MUST NEVER be queried or sent to Gemini
    db_connection.execute(
        "INSERT INTO investment_accounts (name, broker) VALUES ('SECRET-BROKER-ACC', 'GBM')"
    )
    aapl = _insert_asset(db_connection, "AAPL", "Apple", "stock")
    xom = _insert_asset(db_connection, "XOM", "Exxon", "stock")
    btc = _insert_asset(db_connection, "BTC-USD", "Bitcoin", "crypto")
    sp500 = _insert_asset(db_connection, "^GSPC", "S&P 500", "index")

    now = datetime(2026, 11, 28, 13, 35, tzinfo=UTC)  # 07:35 America/Mexico_City
    db_connection.execute(
        "INSERT INTO predictions (asset_id, timestamp, action, confidence) VALUES "
        "(%s, %s, 'BUY', 0.88), (%s, %s, 'SELL', 0.76)",
        (aapl, now, xom, now),
    )
    base = datetime(2026, 11, 20, 0, 0, tzinfo=UTC)
    for idx, close in enumerate(["100", "101", "102", "103", "104", "105", "106", "112"]):
        db_connection.execute(
            "INSERT INTO prices (asset_id, timestamp, close) VALUES (%s, %s, %s)",
            (btc, base + timedelta(days=idx), close),
        )
    db_connection.execute(
        "INSERT INTO prices (asset_id, timestamp, close) VALUES (%s, %s, 6000), (%s, %s, 6060)",
        (sp500, base, sp500, base + timedelta(days=1)),
    )
    db_connection.execute(
        "INSERT INTO macro_series (id, label, country, unit, frequency, source) VALUES "
        "('mx_cetes_364d', 'Cetes 364d', 'MX', 'percent', 'weekly', 'Banxico'), "
        "('mx_inflation_yoy', 'Inflación anual MX', 'MX', 'percent', 'monthly', 'INEGI') "
        "ON CONFLICT (id) DO NOTHING"
    )
    db_connection.execute(
        "INSERT INTO macro_observations (series_id, observation_date, value) VALUES "
        "('mx_cetes_364d', '2026-11-26', 10.5), ('mx_inflation_yoy', '2026-10-01', 4.2)"
    )

    spy_conn = _SqlSpyConnection(db_connection)
    spy_repo = LocalPostgresRepository(connection=spy_conn)  # type: ignore[arg-type]
    spy_llm = LlmRepository(connection=spy_conn)  # type: ignore[arg-type]
    spy_llm.insert_output(
        kind=DIGEST_KIND,
        subject=None,
        as_of=datetime(2026, 11, 28, 13, 0, tzinfo=UTC),
        model="gemini-3.8-flash",
        prompt_version=DIGEST_PROMPT_VERSION,
        payload=json.loads(_sample_digest_json()),
    )

    spy_conn.queries.clear()
    inputs = collect_public_analysis_inputs(spy_repo, spy_llm, as_of_date=now.date())
    assert spy_conn.queries
    for sql_text in spy_conn.queries:
        assert _PERSONAL_TABLE_RE.search(sql_text) is None, f"Personal table touched: {sql_text}"
    assert inputs["macro"]["real_rate"] is not None
    assert len(inputs["news_digests"]) == 1
    later = now.date() + timedelta(days=3)
    assert collect_public_analysis_inputs(spy_repo, spy_llm, as_of_date=later)["news_digests"] == []

    sdk = _FakeSdk([_sample_analysis_json()])
    client = GeminiClient(config=GeminiConfig(api_key="test-key"), repository=spy_llm, sdk_client=sdk)
    first = generate_daily_analysis(spy_repo, spy_llm, client, now=now)
    assert first["status"] == "ok"
    assert first["as_of"] == "2026-11-28"
    assert "SECRET-BROKER-ACC" not in sdk.calls[0]["input"]
    assert "no es asesoría de inversión" in sdk.calls[0]["input"]

    # Same Mexico City day -> skipped without a second Gemini call
    second = generate_daily_analysis(spy_repo, spy_llm, client, now=now + timedelta(hours=4))
    assert (second["status"], second["reason"]) == ("skipped", "already_exists")
    assert len(sdk.calls) == 1

    # Next day: Helium is saturated and Hydrogen has no budget left -> 3.8 Flash
    # writes it. The digest model never writes the analysis.
    busy = RuntimeError("the model is currently experiencing high demand")
    busy.status_code = 503  # type: ignore[attr-defined]
    next_day = now + timedelta(days=1)
    for _ in range(15):
        spy_llm.insert_call(model="gemini-4-hydrogen", kind="daily_analysis", status="error", called_at=next_day)
    fallback_sdk = _FakeSdk([busy, busy, busy, _sample_analysis_json()])
    fallback_client = GeminiClient(
        config=GeminiConfig(api_key="test-key"), repository=spy_llm, sdk_client=fallback_sdk,
        sleeper=lambda _s: None, now_fn=lambda: next_day,
    )
    third = generate_daily_analysis(spy_repo, spy_llm, fallback_client, now=next_day)
    assert (third["status"], third["model"]) == ("ok", "gemini-3.8-flash")
    assert [c["model"] for c in fallback_sdk.calls] == ["gemini-helium"] * 3 + ["gemini-3.8-flash"]


def test_daily_analysis_endpoint_and_cli_skip_when_unconfigured(
    api_client: TestClient,
    llm_repo: LlmRepository,
    db_connection: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    db_connection.execute("DELETE FROM llm_outputs")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    # CLI graceful skip when unconfigured
    assert daily_analysis_cli.main([]) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "skipped"

    # Endpoints empty + unconfigured
    for path in ("/api/ai/daily-analysis",):
        body = api_client.get(path).json()
        assert body["data_sufficient"] is False
        assert "GEMINI_API_KEY" in body["reason"]
        assert body["payload"] is None

    secret = "AIza-fake-secret-digest-analysis"
    monkeypatch.setenv("GEMINI_API_KEY", secret)
    empty_configured = api_client.get("/api/ai/daily-analysis").json()
    assert empty_configured["data_sufficient"] is False
    assert "07:30" in empty_configured["reason"]

    llm_repo.insert_output(
        kind=DAILY_ANALYSIS_KIND,
        subject=None,
        as_of=datetime(2026, 11, 28, 0, 0, tzinfo=UTC),
        model="gemini-4-hydrogen",
        prompt_version=DAILY_ANALYSIS_PROMPT_VERSION,
        payload=json.loads(_sample_analysis_json()),
    )

    analysis_resp = api_client.get("/api/ai/daily-analysis")
    assert analysis_resp.status_code == 200 and secret not in analysis_resp.text
    analysis_body = analysis_resp.json()
    assert analysis_body["data_sufficient"] is True
    assert analysis_body["model"] == "gemini-4-hydrogen"
    assert analysis_body["payload"]["headline_es"].startswith("Tecnología")
