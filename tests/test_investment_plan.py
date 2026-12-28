from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers import investments
from brain.investments.plan import plan_status
from collector.local_repository import LocalPostgresRepository

TODAY = date(2026, 1, 2)
FX = Decimal(20)


def target(symbol: str, pct: str, sleeve: str = "indizada", kind: str = "etf") -> dict:
    return {"symbol": symbol, "instrument_type": kind, "sleeve": sleeve, "target_pct": Decimal(pct)}


def held(symbol: str, value: int | None, kind: str = "etf") -> dict:
    return {"symbol": symbol, "instrument_type": kind,
            "market": {"status": "no_price" if value is None else "valued", "value_mxn_cents": value}}


def status(targets: list[dict], positions: list[dict], prices: dict[str, str], amount: int, **over) -> dict:
    quotes = {symbol: (f"{symbol}.MX", TODAY, Decimal(price)) for symbol, price in prices.items()}
    return plan_status(targets, positions, quotes, **{
        "amount_cents": amount, "broker": "gbm", "company_limit_pct": None, "fx": FX, **over})


def bought(result: dict) -> dict[str, str | None]:
    return {row["symbol"]: row["units"] for row in result["rows"]}


def test_money_goes_to_what_is_behind_and_nothing_is_sold() -> None:
    result = status([target("AAA", "50"), target("BBB", "50")], [held("AAA", 90_000), held("BBB", 10_000)],
                    {"AAA": "10", "BBB": "10"}, 50_000)
    assert bought(result) == {"AAA": "0", "BBB": "49"}
    assert [row["current_pct"] for row in result["rows"]] == [90.0, 10.0]


def test_purchases_and_commission_never_exceed_the_amount() -> None:
    result = status([target("AAA", "60"), target("BBB", "40")], [], {"AAA": "33.33", "BBB": "71.07"}, 100_000)
    spent = sum(row["buy_mxn_cents"] for row in result["rows"])
    assert result["fee_mxn_cents"] > 0 and result["leftover_mxn_cents"] >= 0
    assert spent + result["fee_mxn_cents"] + result["leftover_mxn_cents"] == 100_000


def test_an_expensive_unit_is_bought_only_when_it_brings_the_mix_closer() -> None:
    mix = [target("AAA", "50"), target("BBB", "50")]
    assert bought(status(mix, [], {"AAA": "900", "BBB": "5000"}, 100_000)) == {"AAA": "1", "BBB": "0"}
    waits = status([target("AAA", "10"), target("BBB", "90")], [], {"AAA": "900", "BBB": "5000"}, 100_000)
    assert (bought(waits), waits["leftover_mxn_cents"]) == ({"AAA": "0", "BBB": "0"}, 100_000)


def test_without_a_price_there_is_an_amount_but_no_units() -> None:
    result = status([target("FONDO", "100", kind="fondo")], [], {}, 100_000)
    assert (result["rows"][0]["buy_mxn_cents"], result["rows"][0]["units"]) == (100_000, None)


def test_a_holding_of_unknown_value_stops_the_split_and_is_named() -> None:
    result = status([target("AAA", "50"), target("BBB", "50")], [held("AAA", None)], {"BBB": "10"}, 50_000)
    assert result["unknown_symbols"] == ["AAA"]
    assert all(row["buy_mxn_cents"] is None and row["current_pct"] is None for row in result["rows"])


def test_warnings_for_a_heavy_company_and_two_funds_of_the_same_index() -> None:
    positions = [held("ACME", 40_000, "accion_mx"), held("IVV", 60_000)]
    mix = [target("IVV", "50"), target("SPYM", "50")]
    result = status(mix, positions, {"IVV": "10", "SPYM": "10"}, 0, company_limit_pct=Decimal(25))
    assert result["heavy_companies"] == [{"symbol": "ACME", "pct": 40.0}]
    assert result["same_index"] == [{"index": "S&P 500", "symbols": ["IVV", "SPYM"]}]
    assert result["outside"] == [{"symbol": "ACME", "value_mxn_cents": 40_000}]


@pytest.fixture
def client(repository: LocalPostgresRepository, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    monkeypatch.setattr(investments, "_today", lambda: TODAY)
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_scenario_save_a_plan_and_split_the_month(client: TestClient) -> None:
    url = "/api/investments/plan"
    assert client.get(url).json()["plan"] is None
    account = client.put("/api/investments/accounts", json={"name": "Plan"}).json()
    client.put("/api/investments/transactions", json={
        "client_id": str(uuid.uuid4()), "account_id": account["id"], "trade_date": "2025-12-01", "kind": "buy",
        "symbol": "FONDOX", "instrument_type": "fondo", "quantity": "10", "amount_cents": 10_000, "currency": "MXN"})
    client.put("/api/investments/manual-prices",
               json={"symbol": "FONDOX", "price_date": "2025-12-31", "price_mxn": "10"})

    mix = [{"symbol": "fondox", "instrument_type": "fondo", "sleeve": "indizada", "target_pct": "50"},
           {"symbol": "FONDOY", "instrument_type": "fondo", "sleeve": "patrimonial", "target_pct": "50"}]
    body = {"monthly_cents": 20_000, "company_limit_pct": "10", "broker": "gbm", "targets": mix}
    assert client.put(url, json={**body, "targets": mix[:1]}).status_code == 422
    assert client.put(url, json={**body, "targets": [mix[0], mix[0]]}).status_code == 422
    assert client.put(url, json={**body, "targets": [{**mix[0], "target_pct": "100"}]}).status_code == 200
    assert client.put(url, json=body).status_code == 200

    saved = client.get(url).json()
    assert [row["symbol"] for row in saved["plan"]["targets"]] == ["FONDOX", "FONDOY"]
    assert [row["buy_mxn_cents"] for row in saved["status"]["rows"]] == [5_000, 15_000]
    assert client.get(url, params={"amount_cents": 0}).json()["status"]["rows"][1]["buy_mxn_cents"] == 0
