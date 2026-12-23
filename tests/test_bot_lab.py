from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.botlab.engine import LabConfig, LabData, LabError, replay, run_lab, trading_days, usable
from brain.trading_costs import deposit_cost, market_for, order_cost
from collector.local_repository import LocalPostgresRepository
from collector.simulator_repository import SimulatorRepository

D = Decimal
START = date(2025, 1, 1)
FX = [(START - timedelta(days=30), D(20))]


def _series(closes: list) -> list[tuple[date, Decimal]]:
    return [(START + timedelta(days=i), D(str(close))) for i, close in enumerate(closes)]


def _data(prices: dict, dividends: dict | None = None, signals: dict | None = None) -> LabData:
    return LabData(prices={k: _series(v) for k, v in prices.items()}, fx=FX, dividends=dividends or {},
                   signals=signals or {})


def _config(strategy: str = "hold", broker: str = "gbm", **extra) -> LabConfig:
    return LabConfig(strategy=strategy, broker=broker, capital=D(100_000), **{"slippage_bps": D(0), **extra})


@pytest.mark.parametrize(("args", "expected"), [
    (("gbm", "us", "buy", 1_000, 100), "2.9"),
    (("ibkr", "us", "buy", 1_000, 100), "1"),  # minimum
    (("ibkr", "us", "buy", 50, 100), "0.5"),  # the 1 % cap beats the minimum
    (("ibkr", "us", "buy", 4_000, 10), "2"),  # 400 shares
    (("ibkr", "mx", "buy", 10_000, 50), "60"),  # minimum
    (("ibkr", "mx", "sell", 100_000, 50), "100"),
    (("alpaca", "us", "buy", 10_000, 100), "0"),
    (("alpaca", "us", "sell", 10_000, 100), "0.206"),
    (("bitso", "crypto", "buy", 1_000, 100), "7.8"),
])
def test_order_cost_follows_the_published_rates(args, expected) -> None:
    broker, market, side, notional, price = args
    assert order_cost(broker, market, side, D(notional), D(price)) == D(expected)


def test_deposit_cost_and_markets() -> None:
    assert [deposit_cost(b, "us", D(a)) for b, a in (("ibkr", 1_000), ("alpaca", 1_000), ("alpaca", 10_000),
                                                     ("gbm", 1_000))] == [D(2), D(15), D(40), D(0)]
    assert [market_for(t) for t in ("ZZUS", "ZZ.MX", "ZZ-USD", "^GSPC", "SHOP.TO", "MXN=X")] == [
        "us", "mx", "crypto", None, None, None]
    with pytest.raises(ValueError):
        order_cost("alpaca", "mx", "buy", D(1), D(1))


def test_a_decision_never_sees_the_close_it_trades_at() -> None:
    closes = [100] * 230 + [150] * 70  # crosses the average inside a month
    data = _data({"ZZUS": closes})
    days = trading_days("trend", data, START)
    first = replay(_config("trend"), data, days)["trades"][0]
    traded = (date.fromisoformat(first["date"]) - START).days
    assert first["side"] == "buy" and traded > 230

    crashed = [*closes[:traded], 1, *closes[traded + 1:]]
    again = replay(_config("trend"), _data({"ZZUS": crashed}), days)["trades"][0]
    assert (again["date"], again["side"]) == (first["date"], "buy")


def test_a_full_exit_leaves_nothing_behind_so_the_bot_can_buy_again() -> None:
    closes = [33.33 + (i % 7) * 6.35 for i in range(80)]
    signals = {"ZZUS": [(START, "BUY"), (START + timedelta(days=20), "SELL"), (START + timedelta(days=40), "BUY")]}
    data = _data({"ZZUS": closes}, signals=signals)
    run = replay(_config("model", "ibkr"), data, trading_days("model", data, START))
    assert [(t["date"], t["side"]) for t in run["trades"]] == [
        ("2025-01-02", "buy"), ("2025-01-22", "sell"), ("2025-02-11", "buy")]
    assert len(set(run["equity"][21:40])) == 1  # all cash: prices no longer move it


def test_whole_shares_and_exact_costs_at_gbm() -> None:
    data = _data({"ZZ.MX": [300] * 80})
    run = replay(_config(), data, trading_days("hold", data, START))
    # 100,000 less 0.29 % buys 332 whole shares; flat prices only lose the commission.
    assert [t["amount_cents"] for t in run["trades"]] == [332 * 300 * 100]
    assert run["equity"][-1] == D(100_000) - D(332 * 300) * D("0.0029")


def test_rebalance_sells_the_winner_to_buy_the_loser() -> None:
    data = _data({"AA.MX": [100] * 20 + [200] * 60, "BB.MX": [100] * 80})
    trades = replay(_config("rebalance"), data, trading_days("rebalance", data, START))["trades"]
    assert [(t["ticker"], t["side"]) for t in trades[2:4]] == [("AA.MX", "sell"), ("BB.MX", "buy")]


def test_dividends_go_to_shares_held_before_the_ex_date_and_are_reinvested_next_period() -> None:
    dividends = {"ZZ.MX": [(START, D(50)), (START + timedelta(days=5), D(2))]}
    data = _data({"ZZ.MX": [300] * 80}, dividends)
    run = replay(_config(), data, trading_days("hold", data, START))
    assert run["equity"][5] - run["equity"][4] == 332 * 2
    # 664 MXN buy 2 more shares on February 1st; at a flat price only the commission is lost.
    assert (run["trades"][-1]["date"], run["trades"][-1]["amount_cents"]) == ("2025-02-01", 60_000)
    assert run["equity"][-1] == run["equity"][5] - D(600) * D("0.0029")

    pricey = replay(_config("hold", "ibkr"), data, trading_days("hold", data, START))
    assert len(pricey["trades"]) == 1  # a 60 MXN minimum on 664 MXN is not worth paying


def test_impossible_runs_say_why() -> None:
    with pytest.raises(LabError, match="un solo mercado"):
        run_lab(_config(), _data({"ZZUS": [1] * 80, "ZZ.MX": [1] * 80}), START)
    with pytest.raises(LabError, match="suficientes precios"):
        run_lab(_config("trend"), _data({"ZZUS": [1] * 80}), START)
    with pytest.raises(LabError, match="no opera"):
        run_lab(_config("rebalance", "alpaca"), _data({"ZZ.MX": [1] * 80}), START)


def test_closes_nobody_could_trade_at_are_dropped() -> None:
    assert usable(_series([10, 0, -3, "NaN", 11])) == [(START, D(10)), (START + timedelta(days=4), D(11))]


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    yield TestClient(app)
    app.dependency_overrides.clear()


def _store(repository: LocalPostgresRepository, ticker: str, closes: list[float]) -> str:
    asset_id = repository.get_or_create_asset(ticker, asset_class="stock")
    stamps = pd.date_range("2025-01-01", periods=len(closes), freq="D", tz="UTC")
    values = np.array(closes, dtype=float)
    repository.upsert_prices(asset_id, pd.DataFrame(
        {"timestamp": stamps, "open": values, "high": values, "low": values, "close": values, "volume": 1.0}))
    return asset_id


def test_api_compares_brokers_and_runs_a_bot(client: TestClient, repository: LocalPostgresRepository) -> None:
    _store(repository, "MXN=X", [20.0] * 90)
    _store(repository, "ZZLABA", [100.0 + i for i in range(90)])
    _store(repository, "ZZLABB", [100.0] * 90)

    costs = client.get("/api/bot-lab/costs", params={"amount_cents": 500_000, "purchases": 12}).json()
    # 5,000 MXN = 250 USD: 0.29 %; 1 + 2 USD; 1.5 %, twelve times at 20 MXN per USD.
    assert [(i["broker"], i["yearly_cents"]) for i in costs["items"]] == [
        ("gbm", 17_400), ("ibkr", 72_000), ("alpaca", 90_000)]

    body = {"tickers": ["zzlaba", "ZZLABB"], "strategy": "rebalance", "broker": "gbm",
            "capital_cents": 10_000_000, "start": "2025-01-01"}
    result = client.post("/api/bot-lab/run", json=body).json()
    assert result["verdict"] == "lost" and len(result["halves"]) == 2 and len(result["series"]) == 90
    assert {b["broker"] for b in result["brokers"]} == {"gbm", "ibkr", "alpaca"}
    assert result["bot"]["yearly_return_pct"] is None  # under a year is not annualized

    unknown = client.post("/api/bot-lab/run", json={**body, "tickers": ["ZZNOPE"]})
    assert unknown.status_code == 422 and "ZZNOPE" in unknown.json()["detail"]
    # A NUL byte used to reach the database and come back as "database unavailable".
    assert client.post("/api/bot-lab/run", json={**body, "tickers": ["A\u0000B"]}).status_code == 422
    alone = client.post("/api/bot-lab/run", json={**body, "tickers": ["ZZLABA"], "strategy": "momentum"})
    assert alone.status_code == 422


def test_api_answers_503_without_a_database() -> None:
    app.dependency_overrides[get_repository] = lambda: None
    try:
        assert TestClient(app).get("/api/bot-lab/costs", params={"amount_cents": 500_000}).status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_signals_written_long_after_their_bar_are_ignored(repository: LocalPostgresRepository) -> None:
    asset_id = _store(repository, "ZZSIG", [1.0])
    run_id = repository.create_model_run(
        model_name="zz", model_version="1", feature_set="f", label_method="l", horizon=5)
    now = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    for days_ago, action in ((30, "BUY"), (2, "SELL")):
        repository.upsert_predictions(asset_id, run_id, pd.DataFrame([{
            "timestamp": now - timedelta(days=days_ago), "action": action, "confidence": 0.7, "probabilities": {}}]))
    signals = SimulatorRepository(pool=repository.pool, connection=repository.connection).live_signals(["ZZSIG"])
    assert signals == {"ZZSIG": [((now - timedelta(days=2)).date(), "SELL")]}
