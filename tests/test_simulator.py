from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import numpy as np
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


def test_cash_dividends_go_to_shares_held_before_the_ex_date_in_mxn() -> None:
    tue, wed = MON.replace(day=6), MON.replace(day=7)
    trades = [
        SimTrade("ZZUS", "buy", MON, D(2)),
        SimTrade("ZZUS", "buy", tue, D(5)),  # bought on the ex-date: no dividend for these
    ]
    dividends = {"ZZUS": [(MON, D("9")), (tue, D("0.5")), (wed, D("1"))]}  # MON: the buy day, not held before

    result = simulate(trades, {"ZZUS": _series("10", "10", "10")}, FX, BENCH, dividends)

    # Tuesday: 2 x 0.50 USD x 20 = 20 MXN; Wednesday: 7 x 1 USD x 25 = 175 MXN; kept as cash.
    assert [row["dividends_cents"] for row in result["series"]] == [0, 2_000, 19_500]
    assert result["summary"]["value_cents"] == 7 * 10 * 25 * 100 + 19_500
    assert result["positions"][0]["value_cents"] == 7 * 10 * 25 * 100  # positions exclude the cash


def test_currency_for_supported_markets() -> None:
    assert [currency_for(t) for t in ("VOO", "BTC-USD", "AC.MX", "^MXX", "^GSPC", "SHOP.TO", "MXN=X")] == [
        "USD", "USD", "MXN", "MXN", "USD", None, None,
    ]


def test_buy_is_priced_at_the_real_close_in_mxn_and_compared_with_the_same_money_in_indices() -> None:
    trades = [SimTrade("ZZUS", "buy", MON, D(2), fee_cents=1_000)]
    result = simulate(trades, {"ZZUS": _series("10", "11", "12")}, FX, BENCH)

    # 2 x 10 USD x 20 MXN/USD + 10 MXN fee = 410 MXN put in.
    assert result["series"][0] == {"date": "2026-01-05", "value_cents": 40_000, "invested_cents": 41_000,
                                   "dividends_cents": 0, "^GSPC": 41_000, "^MXX": 41_000}
    # Wednesday: 2 x 12 x 25 = 600 MXN; S&P +10% and peso weaker: 410 x 1.1 x 25/20.
    assert result["summary"] == {"as_of": "2026-01-07", "value_cents": 60_000, "invested_cents": 41_000,
                                 "gain_cents": 19_000, "gain_pct": 46.34, "dividends_cents": 0,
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


def test_runtime_scenario_simulated_portfolio(client: TestClient, repository: LocalPostgresRepository) -> None:
    mx = repository.get_or_create_asset("ZZMX.MX", asset_class="stock")
    repository.insert_dividends(mx, [(date(2026, 1, 7), Decimal("0.5"))], "MXN", "test")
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
    # ZZMX.MX bought on the 6th pays 10 x 0.50 MXN on the 7th, kept as cash.
    assert body["summary"]["dividends_cents"] == 500
    assert body["summary"]["value_cents"] == 1 * 12 * 25 * 100 + 10 * 6 * 100 + 500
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


def test_projection_band_from_constant_returns_is_exact_and_repeatable() -> None:
    from brain.simulator.projection import project

    returns = np.full(600, 0.001)
    points = project(returns, 100_000, years=1)

    assert len(points) == 13 and points[0] == {"month": 0, "p10": 100_000, "p50": 100_000, "p90": 100_000}
    assert points[-1]["p10"] == points[-1]["p90"] == round(100_000 * 1.001 ** 252)
    assert project(np.linspace(-0.02, 0.02, 600), 100_000, 1) == project(np.linspace(-0.02, 0.02, 600), 100_000, 1)


def test_projection_mix_weights_today_values_and_converts_usd() -> None:
    from brain.simulator.projection import mix_returns

    days = [date(2026, 1, 5), date(2026, 1, 6)]
    def series(*closes: int) -> list[tuple[date, Decimal]]:
        return [(day, Decimal(close)) for day, close in zip(days, closes, strict=True)]

    prices = {"ZZUS": series(10, 10), "ZZMX.MX": series(5, 6)}
    fx = series(20, 22)  # USD stock flat, peso weaker: +10 % in MXN
    returns, since = mix_returns([{"ticker": "ZZUS", "value_cents": 300}, {"ticker": "ZZMX.MX", "value_cents": 100}],
                                 prices, fx)

    assert since == days[0] and returns.tolist() == pytest.approx([0.75 * 0.10 + 0.25 * 0.20])


def test_projection_says_why_when_history_is_short(client: TestClient) -> None:
    portfolio = client.post("/api/simulator/portfolios", json={"name": "Rango"}).json()
    url = f"/api/simulator/portfolios/{portfolio['id']}"
    client.post(f"{url}/trades", json={"ticker": "ZZUS", "trade_date": "2026-01-05", "quantity": "1"})

    body = client.get(f"{url}/projection?years=3").json()

    assert body["data_sufficient"] is False and "Hace falta al menos 500 días" in body["reason"]
    assert "no predicción" in body["note"]
    assert client.get(f"{url}/projection?years=11").status_code == 422


def test_valuation_ratios_skip_meaningless_cases() -> None:
    from brain.simulator.fundamentals import peer_medians, ratios

    facts = {"NetIncomeLoss": {"value": Decimal(-5)}, "StockholdersEquity": {"value": Decimal(-1)},
             "EntityCommonStockSharesOutstanding": {"value": Decimal(10)}}
    assert ratios(facts, Decimal(2)) == {"pe": None, "pb": None, "debt_to_equity": None, "roe": None}
    assert peer_medians([{"pe": 10.0, "pb": None, "debt_to_equity": 1.0, "roe": 5.0},
                         {"pe": 30.0, "pb": None, "debt_to_equity": 3.0, "roe": 15.0}]) == {
        "pe": 20.0, "pb": None, "debt_to_equity": 2.0, "roe": 10.0}


def test_valuation_uses_last_fiscal_year_and_latest_balance(
    client: TestClient, repository: LocalPostgresRepository
) -> None:
    asset_id = repository.get_or_create_asset("ZZUS", asset_class="stock")

    def fact(concept: str, value: int, period_end: str, fiscal_period: str = "FY") -> dict:
        return {"asset_id": asset_id, "taxonomy": "us-gaap", "concept": concept, "unit": "USD",
                "period_end": date.fromisoformat(period_end), "fiscal_year": 2025, "fiscal_period": fiscal_period,
                "filed_date": date(2026, 2, 1), "accession": f"zz-{concept}-{period_end}", "value": value}

    repository.upsert_fundamental_facts([
        fact("NetIncomeLoss", 120, "2025-12-31"),
        fact("NetIncomeLoss", 999, "2026-01-31", fiscal_period="Q1"),  # quarterly: ignored for P/U
        fact("StockholdersEquity", 600, "2025-12-31"),
        fact("LongTermDebt", 300, "2025-12-31"),
        fact("EntityCommonStockSharesOutstanding", 100, "2025-12-31"),
    ])
    portfolio = client.post("/api/simulator/portfolios", json={"name": "Valuación"}).json()
    url = f"/api/simulator/portfolios/{portfolio['id']}"
    for ticker in ("ZZUS", "ZZMX.MX"):
        client.post(f"{url}/trades", json={"ticker": ticker, "trade_date": "2026-01-05", "quantity": "1"})

    body = client.get(f"{url}/valuation").json()

    us, mx = sorted(body["items"], key=lambda item: item["ticker"], reverse=True)
    assert us["metrics"] == {"pe": 10.0, "pb": 2.0, "debt_to_equity": 0.5, "roe": 20.0, "dividend_yield": 0.0}
    assert us["fiscal_year_end"] == "2025-12-31"
    assert mx["available"] is False and "SEC" in mx["reason"]
    assert "no una recomendación" in body["note"] and "12 meses" in body["dividend_note"]


def test_valuation_dividend_yield_is_trailing_12_months_with_corrections(
    client: TestClient, repository: LocalPostgresRepository
) -> None:
    fibra = repository.get_or_create_asset("ZZMX.MX", asset_class="fibra")
    recent = date.today() - timedelta(days=30)
    assert repository.insert_dividends(fibra, [(recent, Decimal("0.2")), (date.today() - timedelta(days=400),
                                                                          Decimal("9"))], "MXN", "test") == 2
    assert repository.insert_dividends(fibra, [(recent, Decimal("0.2"))], "MXN", "test") == 0  # re-fetch: no-op
    assert repository.insert_dividends(fibra, [(recent, Decimal("0.20001"))], "MXN", "test") == 0  # Yahoo noise
    repository.insert_dividends(fibra, [(recent, Decimal("0.3"))], "MXN", "test")  # provider correction
    portfolio = client.post("/api/simulator/portfolios", json={"name": "Dividendos"}).json()
    url = f"/api/simulator/portfolios/{portfolio['id']}"
    client.post(f"{url}/trades", json={"ticker": "ZZMX.MX", "trade_date": "2026-01-05", "quantity": "1"})

    (item,) = client.get(f"{url}/valuation").json()["items"]

    assert item["available"] is False and item["dividend_yield"] == 5.0  # 0.3 / close 6, old one excluded
