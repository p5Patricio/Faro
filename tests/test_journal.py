from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers.journal import get_today
from brain.journal import benchmark_for, review, scoreboard
from collector.local_repository import LocalPostgresRepository

DAY = date(2026, 1, 5)


def _closes(start: str, end: str, days: int = 30) -> list[tuple[date, Decimal]]:
    return [(DAY, Decimal(start)), (DAY + timedelta(days=days), Decimal(end))]


def _decision(action: str, ticker: str = "ZZUS", confidence: int = 80) -> dict:
    return {"decided_on": DAY, "ticker": ticker, "action": action, "confidence_pct": confidence}


@pytest.mark.parametrize(("action", "right"), [("buy", False), ("hold", False), ("sell", True), ("avoid", True)])
def test_a_decision_is_right_only_when_it_beats_the_index(action: str, right: bool) -> None:
    # The asset rose 5 % but the index rose 10 %: buying was a mistake even with a gain.
    closes = {"ZZUS": _closes("100", "105"), "^GSPC": _closes("100", "110")}
    result = review(_decision(action), closes, [(DAY, "SELL")], DAY + timedelta(days=40))

    month, quarter, _ = result["reviews"]
    assert (month["asset_pct"], month["index_pct"], month["right"], month["model_right"]) == (5.0, 10.0, right, True)
    assert quarter["status"] == "pending"


def test_pesos_compare_with_the_ipc_and_unsupported_currencies_are_refused() -> None:
    assert [benchmark_for(t) for t in ("AC.MX", "SPY", "BTC-USD", "SHOP.TO")] == ["^MXX", "^GSPC", "^GSPC", None]


def test_old_prices_and_old_signals_do_not_count() -> None:
    closes = {"ZZUS": [(DAY, Decimal(100)), (DAY + timedelta(days=20), Decimal(120))], "^GSPC": _closes("100", "110")}
    result = review(_decision("buy"), closes, [(DAY - timedelta(days=8), "BUY"), (DAY + timedelta(days=1), "SELL")],
                    DAY + timedelta(days=40))
    assert result["model_signal"] is None  # one is stale, the other came after the decision
    assert result["reviews"][0]["status"] == "no_price"


def test_scoreboard_compares_confidence_with_hits_and_the_model_on_shared_decisions() -> None:
    today = DAY + timedelta(days=40)
    closes = {"ZZUS": _closes("100", "120"), "^GSPC": _closes("100", "110")}
    rows = [
        {**d, **review(d, closes, signals, today)}
        for d, signals in [
            (_decision("buy", confidence=90), [(DAY, "SELL")]),
            (_decision("sell", confidence=70), [(DAY, "HOLD")]),  # the model had no opinion
        ]
    ]
    month = scoreboard(rows)[0]
    assert (month["scored"], month["enough"], month["hit_pct"], month["confidence_pct"]) == (2, False, 50.0, 80.0)
    assert month["versus_model"] == {"decisions": 1, "user_hits": 1, "model_hits": 0}
    assert scoreboard(rows)[2]["hit_pct"] is None


@pytest.fixture
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    app.dependency_overrides[get_today] = lambda: DAY
    yield TestClient(app)
    app.dependency_overrides.clear()


def _store(repository: LocalPostgresRepository, ticker: str, closes: list[tuple[date, Decimal]]) -> None:
    asset_id = repository.get_or_create_asset(ticker, asset_class="stock")
    repository.upsert_prices(asset_id, pd.DataFrame([
        {"timestamp": pd.Timestamp(day, tz="UTC"), "open": float(c), "high": float(c), "low": float(c),
         "close": float(c), "volume": 1.0} for day, c in closes
    ]))


PAYLOAD = {"ticker": " zzus ", "action": "buy", "thesis": "Crece más que el sector.",
           "change_my_mind": "Dos trimestres con ventas a la baja.", "confidence_pct": 70}


def test_journal_end_to_end(client: TestClient, repository: LocalPostgresRepository) -> None:
    _store(repository, "ZZUS", _closes("100", "120"))
    _store(repository, "^GSPC", _closes("100", "110"))

    created = client.post("/api/journal/decisions", json={**PAYLOAD, "decided_on": "2020-01-01"})
    assert created.status_code == 201
    assert (created.json()["ticker"], created.json()["decided_on"]) == ("ZZUS", "2026-01-05")  # never backdated
    url = f"/api/journal/decisions/{created.json()['id']}"

    app.dependency_overrides[get_today] = lambda: DAY + timedelta(days=30)
    body = client.get("/api/journal/decisions").json()
    (decision,) = body["decisions"]
    assert decision["can_delete"] is False
    assert decision["reviews"][0]["right"] is True
    assert body["scoreboard"][0]["hit_pct"] == 100.0
    assert client.delete(url).status_code == 409

    app.dependency_overrides[get_today] = lambda: DAY
    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 404


@pytest.mark.parametrize("change", [{"ticker": "SHOP.TO"}, {"ticker": "SINPRECIO"}, {"thesis": "  "},
                                    {"change_my_mind": ""}, {"confidence_pct": 49}])
def test_invalid_decisions_are_refused(client: TestClient, change: dict) -> None:
    assert client.post("/api/journal/decisions", json={**PAYLOAD, **change}).status_code == 422


def test_journal_answers_503_without_the_migration(client: TestClient, db_connection) -> None:
    db_connection.execute("DROP TABLE investment_decisions")
    response = client.get("/api/journal/decisions")
    assert response.status_code == 503
    assert "0024" in response.json()["detail"]
