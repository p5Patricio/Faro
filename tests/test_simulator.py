from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.simulator.valuation import SimTrade, SimulationError, currency_for, simulate
from collector.local_repository import LocalPostgresRepository

D = Decimal
MON, TUE, WED = date(2026, 1, 5), date(2026, 1, 6), date(2026, 1, 7)
SAT = date(2026, 1, 10)


def _series(*closes: str, start: date = MON) -> list[tuple[date, Decimal]]:
    return [(start.replace(day=start.day + i), D(close)) for i, close in enumerate(closes)]


FX = _series("20", "20", "25")
BENCH = {"^GSPC": _series("100", "100", "110"), "^MXX": _series("50", "50", "50")}


def test_currency_for_supported_markets() -> None:
    assert [currency_for(t) for t in ("VOO", "BTC-USD", "AC.MX", "^MXX", "^GSPC", "SHOP.TO", "MXN=X")] == [
        "USD", "USD", "MXN", "MXN", "USD", None, None,
    ]


def test_buy_is_priced_at_the_real_close_in_mxn_and_compared_with_the_same_money_in_indices() -> None:
    trades = [SimTrade("ZZUS", "buy", MON, D(2), fee_cents=1_000)]
    result = simulate(trades, {"ZZUS": _series("10", "11", "12")}, FX, BENCH)

    # 2 x 10 USD x 20 MXN/USD + 10 MXN fee = 410 MXN put in.
    assert result["series"][0] == {"date": "2026-01-05", "value_cents": 40_000, "invested_cents": 41_000,
                                   "^GSPC": 41_000, "^MXX": 41_000}
    # Wednesday: 2 x 12 x 25 = 600 MXN; S&P +10% and peso weaker: 410 x 1.1 x 25/20.
    assert result["summary"] == {"as_of": "2026-01-07", "value_cents": 60_000, "invested_cents": 41_000,
                                 "gain_cents": 19_000, "gain_pct": 46.34,
                                 "benchmarks": {"^GSPC": 56_375, "^MXX": 41_000}}
    assert result["positions"] == [{"ticker": "ZZUS", "quantity": "2", "value_cents": 60_000}]


def test_a_weekend_trade_uses_the_last_close_before_it() -> None:
    trades = [SimTrade("ZZMX.MX", "buy", SAT, D(1))]
    result = simulate(trades, {"ZZMX.MX": _series("10", "11", "12")}, FX, BENCH)

    assert result["series"] == []  # no trading day after it yet
    with pytest.raises(SimulationError, match="No hay precio"):
        simulate([SimTrade("ZZMX.MX", "buy", date(2025, 12, 1), D(1))], {"ZZMX.MX": _series("10")}, FX, BENCH)


def test_selling_more_than_held_is_rejected() -> None:
    trades = [SimTrade("ZZMX.MX", "buy", MON, D(1)), SimTrade("ZZMX.MX", "sell", TUE, D(2))]
    with pytest.raises(SimulationError, match="No puedes vender más"):
        simulate(trades, {"ZZMX.MX": _series("10", "11", "12")}, FX, BENCH)


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    for ticker, closes in {"ZZUS": [10, 11, 12], "ZZMX.MX": [5, 5, 6], "^GSPC": [100, 100, 110],
                           "^MXX": [50, 50, 50], "MXN=X": [20, 20, 25]}.items():
        asset_id = repository.get_or_create_asset(ticker, asset_class="stock")
        repository.upsert_prices(asset_id, pd.DataFrame({
            "timestamp": pd.date_range("2026-01-05", periods=3, freq="D", tz="UTC"),
            "open": closes, "high": closes, "low": closes, "close": closes, "volume": [1, 1, 1],
        }))
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_runtime_scenario_simulated_portfolio(client: TestClient) -> None:
    portfolio = client.post("/api/simulator/portfolios", json={"name": "Prueba"}).json()
    assert client.post("/api/simulator/portfolios", json={"name": "Prueba"}).status_code == 409
    url = f"/api/simulator/portfolios/{portfolio['id']}"

    buy = client.post(f"{url}/trades", json={"ticker": "zzus", "trade_date": "2026-01-05", "quantity": "2"})
    assert buy.status_code == 201 and buy.json()["ticker"] == "ZZUS"
    client.post(f"{url}/trades", json={"ticker": "ZZMX.MX", "trade_date": "2026-01-06", "quantity": "10"})
    sell = client.post(f"{url}/trades", json={"ticker": "ZZUS", "side": "sell", "trade_date": "2026-01-07",
                                              "quantity": "1"})
    assert sell.status_code == 201

    body = client.get(url).json()
    assert [p["ticker"] for p in body["positions"]] == ["ZZMX.MX", "ZZUS"]
    assert body["summary"]["value_cents"] == 1 * 12 * 25 * 100 + 10 * 6 * 100
    assert body["summary"]["invested_cents"] == 2 * 10 * 20 * 100 + 10 * 5 * 100 - 1 * 12 * 25 * 100
    assert "no es una predicción" in body["disclaimer"]

    errors = {
        "futuro": {"ticker": "ZZUS", "trade_date": "2999-01-01", "quantity": "1"},
        "pesos o dólares": {"ticker": "SHOP.TO", "trade_date": "2026-01-05", "quantity": "1"},
        "No hay precios guardados": {"ticker": "ZZNONE", "trade_date": "2026-01-05", "quantity": "1"},
        "No puedes vender más": {"ticker": "ZZMX.MX", "side": "sell", "trade_date": "2026-01-07",
                                 "quantity": "11"},
    }
    for message, payload in errors.items():
        response = client.post(f"{url}/trades", json=payload)
        assert response.status_code == 422 and message in response.json()["detail"]

    assert client.delete(f"{url}/trades/{buy.json()['id']}").status_code == 409
    assert client.delete(f"{url}/trades/{sell.json()['id']}").status_code == 204
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404


def test_answers_503_until_the_migration_is_applied(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from collector.simulator_repository import SimulatorRepository

    monkeypatch.setattr(SimulatorRepository, "tables_exist", lambda self: False)
    response = client.get("/api/simulator/portfolios")
    assert response.status_code == 503 and "migración 0022" in response.json()["detail"]


@pytest.mark.parametrize("method", ["POST", "DELETE"])
def test_browser_preflight_allows_the_simulator_write_methods(method: str) -> None:
    response = TestClient(app).options(
        "/api/simulator/portfolios",
        headers={"Origin": "http://127.0.0.1:47319", "Access-Control-Request-Method": method,
                 "Access-Control-Request-Headers": "content-type"},
    )

    assert response.status_code == 200
    assert method in response.headers["access-control-allow-methods"]


def test_quantities_are_plain_decimals_never_scientific() -> None:
    from brain.simulator.valuation import format_quantity

    assert [format_quantity(Decimal(q)) for q in ("10", "10.500", "0.0001000")] == ["10", "10.5", "0.0001"]
