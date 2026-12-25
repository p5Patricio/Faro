"""Local AI: resource check, one task at a time, and memory given back at the end.

A small fake of the Ollama API answers instead of a real model."""

from __future__ import annotations

import json
import subprocess
import sys
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.dependencies import APP_CONFIG
from api.main import app, get_repository
from brain import local_ai
from brain.finance.suggestions import batches, build_prompt, group_merchants, read_answer
from brain.local_ai import LocalAiBusy, LocalAiUnavailable, Resources, missing_resources
from collector.local_repository import LocalPostgresRepository
from tests.test_finance_categorization_api import _account, _cat, _category_of, _tx


class FakeOllama:
    def __init__(self) -> None:
        self.loaded: set[str] = set()
        self.prompts: list[str] = []
        self.answer: Any = {"movimientos": []}
        self.gate = threading.Event()
        self.gate.set()


@pytest.fixture()
def ollama(monkeypatch: pytest.MonkeyPatch) -> Iterator[FakeOllama]:
    fake = FakeOllama()

    class Handler(BaseHTTPRequestHandler):
        def _send(self, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(200)
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self._send({"models": [{"name": name} for name in fake.loaded]})

        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            if self.path == "/api/generate":
                assert body["keep_alive"] == 0
                fake.loaded.discard(body["model"])
                return self._send({})
            fake.loaded.add(body["model"])
            fake.prompts.append(body["messages"][0]["content"])
            fake.gate.wait(10)
            content = fake.answer if isinstance(fake.answer, str) else json.dumps(fake.answer)
            return self._send({"message": {"content": content}})

        def log_message(self, *_args: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(local_ai, "ADDRESS", f"127.0.0.1:{server.server_port}")
    monkeypatch.setattr(local_ai, "RUNNER", local_ai.JobRunner())
    monkeypatch.setattr(local_ai, "find_ollama", lambda: "ollama")
    monkeypatch.setattr(local_ai, "model_installed", lambda _model: True)
    monkeypatch.setattr(local_ai, "read_resources", lambda: Resources(16.0, 6.9, 2))
    yield fake
    fake.gate.set()
    local_ai.RUNNER.wait(10)
    server.shutdown()
    server.server_close()


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    ("resources", "expected"),
    [
        (Resources(16.0, 6.9, 2), []),
        (Resources(13.0), []),  # no graphics card: it fits in RAM
        (Resources(7.0, 5.7, 2), ["Falta memoria"]),
        (Resources(16.0, 6.9, 90), ["Otro programa"]),
    ],
)
def test_the_model_only_starts_when_it_fits_and_the_card_is_idle(resources: Resources, expected: list[str]) -> None:
    reasons = missing_resources(resources)
    assert len(reasons) == len(expected)
    assert all(reason.startswith(start) for reason, start in zip(reasons, expected, strict=True))


@pytest.mark.parametrize("answer", [{"ok": 1}, "not json"])
def test_memory_is_released_after_success_and_after_a_failure(ollama: FakeOllama, answer: Any) -> None:
    ollama.answer = answer
    job = local_ai.RUNNER.start("t", {}, lambda model, _job: iter([model.ask_json("hi", {})]))
    local_ai.RUNNER.wait(10)
    assert job.status == ("done" if answer != "not json" else "failed")
    assert job.released is True and ollama.loaded == set()


def test_a_model_the_user_had_loaded_stays_loaded(ollama: FakeOllama) -> None:
    ollama.loaded.add(local_ai.DEFAULT_MODEL)
    local_ai.RUNNER.start("t", {}, lambda model, _job: iter([model.ask_json("hi", {})]))
    local_ai.RUNNER.wait(10)
    assert ollama.loaded == {local_ai.DEFAULT_MODEL}


def test_one_task_at_a_time_and_cancel_stops_between_batches(
    ollama: FakeOllama, monkeypatch: pytest.MonkeyPatch
) -> None:
    ollama.gate.clear()
    job = local_ai.RUNNER.start("t", {}, lambda model, _job: (model.ask_json(str(n), {}) for n in range(5)))
    with pytest.raises(LocalAiBusy):
        local_ai.RUNNER.start("t", {}, lambda _model, _job: iter([]))
    local_ai.RUNNER.cancel("other screen")
    assert not local_ai.RUNNER._cancel.is_set()
    local_ai.RUNNER.cancel("t")
    ollama.gate.set()
    local_ai.RUNNER.wait(10)
    assert (job.status, len(ollama.prompts), ollama.loaded) == ("canceled", 1, set())

    monkeypatch.setattr(local_ai, "read_resources", lambda: Resources(2.0))
    with pytest.raises(LocalAiUnavailable):
        local_ai.RUNNER.start("t", {}, lambda _model, _job: iter([]))


def test_answers_are_limited_to_real_categories_of_the_same_kind() -> None:
    categories = [
        {"id": "1", "slug": "transporte", "name": "Transporte", "kind": "expense"},
        {"id": "2", "slug": "nomina", "name": "Nómina", "kind": "income"},
    ]
    rows = [{"merchant": m, "kind": k} for m, k in
            [("DIDI 01", "expense"), ("Didi 02", "expense"), ("X", "expense"), (None, "expense"), ("ACME", "income")]]
    groups = group_merchants(rows)
    assert [(g["merchant"], g["count"]) for g in groups] == [("DIDI", 2), ("ACME", 1)]
    expense, income = batches(groups)
    prompt, _schema = build_prompt(expense, categories)
    assert "Transporte" in prompt and "Nómina" not in prompt
    wrong_kind = {"movimientos": [{"n": 1, "categoria": "transporte"}, {"n": 9, "categoria": "nomina"}]}
    assert read_answer(wrong_kind, income, categories)[0]["category_id"] is None
    assert read_answer(wrong_kind, expense, categories)[0]["category_id"] == "1"


def test_suggestions_change_nothing_until_the_user_confirms(
    ollama: FakeOllama, client: TestClient, repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    account = _account(db_connection, "familia")
    tx = _tx(db_connection, account, "familia", "TIENDITA RARA 77", cents=987_654)
    _tx(db_connection, account, "familia", "OTRO MES", day="2026-10-10")
    ollama.answer = {"movimientos": [{"n": 1, "categoria": "alimentacion"}]}
    url = "/api/finance/category-suggestions?space=familia&month=2026-09"

    assert client.get(url).json()["local_ai"]["ready"] is True
    assert ollama.prompts == []  # looking at the page never runs the model
    assert client.post(url).status_code == 202
    local_ai.RUNNER.wait(10)

    food = _cat(repository, "alimentacion")
    body = client.get(url).json()
    assert body["job"]["released"] is True
    assert body["job"]["suggestions"] == [
        {"merchant": "TIENDITA RARA", "kind": "expense", "count": 1, "category_id": food}
    ]
    assert "987" not in ollama.prompts[0] and "OTRO MES" not in ollama.prompts[0]
    assert _category_of(db_connection, tx) is None
    assert client.get(url.replace("2026-09", "2026-10")).json()["job"] is None

    rule = {"pattern": "TIENDITA RARA", "category_id": food, "kind": "expense"}
    client.put("/api/finance/category-rules?space=familia", json=rule)
    assert _category_of(db_connection, tx) == food
    assert client.get(url).json()["job"]["suggestions"] == []


def test_pending_headlines_are_scored_locally_without_touching_the_scored_ones(
    ollama: FakeOllama, client: TestClient, db_connection: psycopg.Connection
) -> None:
    db_connection.execute("DELETE FROM news_headlines")
    db_connection.execute(
        "WITH a AS (INSERT INTO assets (ticker, name, asset_class) VALUES ('ZZLOC', 'Z', 'stock') RETURNING id) "
        "INSERT INTO news_headlines (asset_id, source, headline, published_at, sentiment_label, sentiment_score) "
        "SELECT a.id, 's', h, now() - n * interval '1 hour', l, p FROM a, (VALUES "
        "('Newest', 1, NULL, NULL::float), ('Skipped', 2, NULL, NULL), ('Scored', 3, 'positive', 0.9)) v(h, n, l, p)"
    )
    ollama.answer = {"titulares": [{"n": 1, "tono": "negative"}, {"n": 7, "tono": "positive"}]}
    assert client.get("/api/ai/local-news").json()["pending"] == 2
    assert client.post("/api/ai/local-news").status_code == 202
    local_ai.RUNNER.wait(10)

    stored = "SELECT headline, sentiment_label, sentiment_score::float FROM news_headlines"
    assert set(db_connection.execute(stored).fetchall()) == {
        ("Newest", "negative", -0.5), ("Skipped", None, None), ("Scored", "positive", 0.9),
    }
    body = client.get("/api/ai/local-news").json()
    assert (body["pending"], body["job"]["status"], body["job"]["released"]) == (1, "done", True)


def test_a_server_that_never_answers_is_stopped_and_reported_as_released(
    ollama: FakeOllama, monkeypatch: pytest.MonkeyPatch
) -> None:
    options: dict[str, Any] = {} if sys.platform == "win32" else {"start_new_session": True}
    server = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], **options)
    monkeypatch.setattr(local_ai, "_server_running", lambda: False)
    monkeypatch.setattr(local_ai, "_start_server", lambda: server)
    monkeypatch.setattr(local_ai, "_wait_until", lambda condition, _seconds: condition())
    job = local_ai.RUNNER.start("t", {}, lambda _model, _job: iter([]))
    local_ai.RUNNER.wait(20)
    assert (job.status, job.error, job.released) == ("failed", "Ollama no arrancó a tiempo.", True)
    assert server.poll() is not None


@pytest.mark.parametrize("path", ["/api/ai/local-news", "/api/finance/category-suggestions?month=2026-12"])
def test_another_website_cannot_start_the_model(ollama: FakeOllama, client: TestClient, path: str) -> None:
    assert client.post(path, headers={"Origin": "https://example.com"}).status_code == 403
    assert client.post(path, headers={"Origin": APP_CONFIG.cors_origins[0]}).status_code != 403
