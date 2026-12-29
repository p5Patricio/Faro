from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers import investments
from brain.investments.performance import allocation, performance_by_part, portfolio_performance, xirr
from collector.local_repository import LocalPostgresRepository

START = date(2025, 1, 2)
TODAY = date(2026, 1, 2)
IPC = "^MXX"


def op(kind: str, amount: int, day: date = START, symbol: str = "ACME", **over) -> dict:
    return {"account_id": "acc", "symbol": symbol, "kind": kind, "trade_date": day, "amount_cents": amount,
            "fee_cents": 0, "tax_withheld_cents": 0, "fx_rate_to_mxn": Decimal(1), **over}


def held(value: int | None, symbol: str = "ACME", ticker: str | None = "ACME.MX", kind: str = "accion_mx") -> dict:
    status = "valued" if value is not None else "no_price"
    return {"account_id": "acc", "symbol": symbol, "instrument_type": kind,
            "market": {"status": status, "ticker": ticker, "value_mxn_cents": value}}


def perform(operations: list[dict], positions: list[dict], today: date = TODAY) -> dict:
    closes = {IPC: [(START, Decimal(100)), (START + timedelta(days=180), Decimal(100)), (today, Decimal(110))]}
    return portfolio_performance(operations, positions, closes, [], [IPC], today=today)


def test_xirr_matches_a_known_rate_and_needs_money_both_ways() -> None:
    rate = xirr([(START, -1000), (START + timedelta(days=730), 1210)])
    assert rate == pytest.approx(0.10, abs=1e-6)
    assert xirr([(START, -1000)]) is None


def test_return_counts_fees_and_net_dividends_and_compares_the_same_money() -> None:
    operations = [op("buy", 99_000, fee_cents=1_000),
                  op("dividend", 6_000, START + timedelta(days=180), tax_withheld_cents=1_000)]
    result = perform(operations, [held(115_000)])
    assert (result["put_in_mxn_cents"], result["gain_mxn_cents"]) == (100_000, 20_000)
    assert result["annual_return_pct"] == pytest.approx(20.5, abs=0.3)
    # 1,000.00 at 100, minus 50.00 withdrawn at 100, leaves 9.5 units worth 110.
    assert result["benchmarks"][0]["value_mxn_cents"] == 104_500
    assert result["benchmarks"][0]["difference_mxn_cents"] == 10_500


def test_unvalued_positions_and_idle_cash_interest_are_left_out() -> None:
    operations = [op("buy", 1_000), op("buy", 9_000, symbol="FONDO"), op("interest", 500, symbol="EFECTIVO")]
    result = perform(operations, [held(1_100), held(None, "FONDO")])
    assert (result["put_in_mxn_cents"], result["gain_mxn_cents"]) == (1_000, 100)
    assert result["excluded_symbols"] == ["FONDO"]


def test_less_than_a_year_is_not_annualized() -> None:
    result = perform([op("buy", 1_000)], [held(1_200)], today=START + timedelta(days=185))
    assert (result["gain_mxn_cents"], result["annual_return_pct"]) == (200, None)


def test_index_without_prices_or_emptied_by_withdrawals_has_no_figure() -> None:
    sold = perform([op("buy", 1_000), op("sell", 5_000, START + timedelta(days=180))], [])
    assert sold["benchmarks"][0]["value_mxn_cents"] is None
    early = perform([op("buy", 1_000, START - timedelta(days=30))], [held(1_000)])
    assert early["benchmarks"][0]["value_mxn_cents"] is None


def test_each_part_of_the_plan_is_measured_apart_and_so_is_what_is_outside() -> None:
    operations = [op("buy", 1_000, symbol="FONDO"), op("buy", 2_000, symbol="ACME *"), op("buy", 500, symbol="OTRA")]
    positions = [held(1_050, "FONDO"), held(3_000, "ACME *"), held(400, "OTRA")]
    targets = [{"symbol": "FONDO", "sleeve": "indizada"}, {"symbol": "ACME", "sleeve": "patrimonial"}]
    closes = {IPC: [(START, Decimal(100)), (TODAY, Decimal(110))]}
    parts = performance_by_part(operations, positions, targets, closes, [], [IPC], today=TODAY)
    assert [(part["key"], part["gain_mxn_cents"], part["benchmarks"][0]["difference_mxn_cents"]) for part in parts] == [
        ("indizada", 50, -50), ("patrimonial", 1_000, 800), ("fuera", -100, -150)]
    empty = performance_by_part(operations[:1], positions[:1], targets, closes, [], [IPC], today=TODAY)
    assert [(part["key"], part["value_mxn_cents"]) for part in empty] == [("indizada", 1_050), ("patrimonial", None)]


def test_allocation_by_type_currency_and_symbol_ignores_unvalued() -> None:
    result = allocation([held(600), held(300, "SPY", "SPY", "etf"), held(100, "FONDO", None, "fondo"), held(None, "X")])
    assert [(row["key"], row["pct"]) for row in result["by_type"]] == [("accion_mx", 60), ("etf", 30), ("fondo", 10)]
    assert [(row["key"], row["pct"]) for row in result["by_currency"]] == [("MXN", 70), ("USD", 30)]
    assert allocation([])["by_symbol"] == []


@pytest.fixture
def client(repository: LocalPostgresRepository, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    monkeypatch.setattr(investments, "_today", lambda: TODAY)
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_scenario_a_fund_is_valued_with_the_typed_price_until_it_gets_old(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    account = client.put("/api/investments/accounts", json={"name": "Fondos"}).json()
    client.put("/api/investments/transactions", json={
        "client_id": str(uuid.uuid4()), "account_id": account["id"], "trade_date": "2025-01-02", "kind": "buy",
        "symbol": "fondox", "instrument_type": "fondo", "quantity": "100", "amount_cents": 100_000, "currency": "MXN"})
    assert client.get("/api/investments/positions").json()["valuation"]["value_mxn_cents"] is None

    price = {"symbol": "fondox", "price_date": "2025-12-31", "price_mxn": "11.5"}
    assert client.put("/api/investments/manual-prices", json={**price, "price_mxn": "99"}).status_code == 200
    assert client.put("/api/investments/manual-prices", json=price).status_code == 200
    assert client.put("/api/investments/manual-prices", json={**price, "price_date": "2026-01-03"}).status_code == 422

    (position,) = client.get("/api/investments/positions").json()["positions"]
    assert (position["market"]["value_mxn_cents"], position["market"]["ticker"]) == (115_000, None)
    body = client.get("/api/investments/performance").json()
    assert body["performance"]["annual_return_pct"] == 15.0
    assert body["allocation"]["by_type"][0]["key"] == "fondo"
    assert body["parts"] is None
    client.put("/api/investments/plan", json={
        "monthly_cents": 100_000, "broker": "gbm",
        "targets": [{"symbol": "FONDOX", "instrument_type": "fondo", "sleeve": "indizada", "target_pct": "100"}]})
    parts = client.get("/api/investments/performance").json()["parts"]
    assert [(part["key"], part["value_mxn_cents"]) for part in parts] == [("indizada", 115_000), ("patrimonial", None)]

    monkeypatch.setattr(investments, "_today", lambda: date(2026, 6, 1))
    assert client.get("/api/investments/positions").json()["positions"][0]["market"]["status"] == "no_price"
