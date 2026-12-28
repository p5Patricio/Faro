from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.simulator.dosing import DosingConfig, DosingError, add_months, compare
from collector.local_repository import LocalPostgresRepository

D = Decimal
START = date(2024, 1, 1)
DAYS = 200
FX = [(START, D(20))]
RISING = [100 + i for i in range(DAYS)]
FALLING = [400 - i for i in range(DAYS)]
FLAT = [100] * DAYS


def _series(closes: list) -> list[tuple[date, Decimal]]:
    return [(START + timedelta(days=i), D(str(close))) for i, close in enumerate(closes)]


def _config(**extra) -> DosingConfig:
    return DosingConfig(**{"ticker": "ZZUS", "scenario": "lump", "amount": D(120_000), "months": 3,
                           "cash_yield": D(0), "broker": "alpaca", **extra})


def _run(closes: list, dividends: list | None = None, **extra) -> dict:
    return compare(_config(**extra), _series(closes), dividends or [], FX)


def test_months_are_calendar_months_and_short_months_use_their_last_day() -> None:
    assert [add_months(date(2024, 1, 31), n) for n in (0, 1, 12)] == [
        date(2024, 1, 31), date(2024, 2, 29), date(2025, 1, 31)]


@pytest.mark.parametrize("scenario", ["lump", "income"])
def test_buying_sooner_wins_every_time_when_the_price_only_rises_and_never_when_it_only_falls(scenario) -> None:
    up, down = _run(RISING, scenario=scenario, broker="gbm"), _run(FALLING, scenario=scenario, broker="gbm")
    assert (up["now"]["wins"], up["wait"]["wins"], up["ties"]) == (up["starts"], 0, 0)
    assert (down["now"]["wins"], down["wait"]["wins"]) == (0, down["starts"])
    assert up["difference_cents"] > 0 > down["difference_cents"]
    assert up["wait"]["margin_cents"] is None and down["now"]["margin_cents"] is None


def test_every_possible_start_is_used_and_the_period_is_reported() -> None:
    result = _run(RISING)
    last = START + timedelta(days=DAYS - 1)  # 2024-07-18: starts run until 2024-04-18
    assert (result["from"], result["to"]) == (START.isoformat(), last.isoformat())
    assert result["starts"] == (date(2024, 4, 18) - START).days + 1
    assert result["separate_periods"] == 2


def test_the_money_put_in_depends_on_the_situation() -> None:
    assert _run(FLAT, scenario="lump")["contributed_cents"] == 12_000_000
    assert _run(FLAT, scenario="income")["contributed_cents"] == 36_000_000


def test_a_flat_price_leaves_only_costs_and_the_yield_of_the_waiting_cash() -> None:
    # Alpaca charges 1.5 % (at most 40 USD) per deposit: 40 USD once against 30 USD three times.
    flat = _run(FLAT)
    assert (flat["now"]["final_cents"], flat["wait"]["final_cents"]) == (11_920_000, 11_820_000)
    # GBM charges a percentage, so splitting costs the same and the waiting cash decides.
    assert _run(FLAT, broker="gbm")["ties"] == _run(FLAT, broker="gbm")["starts"]
    assert _run(FLAT, broker="gbm", cash_yield=D("0.10"))["wait"]["wins"] == flat["starts"]


def test_the_worst_fall_is_measured_against_the_money_put_in() -> None:
    crash = [*[100] * 20, *[50] * 180]
    result = _run(crash, broker="gbm", months=2)
    assert result["now"]["worst_fall_pct"] == pytest.approx(-50.14, abs=0.01)
    # Half of the money was still in cash when the price halved.
    assert result["wait"]["worst_fall_pct"] == pytest.approx(-25.22, abs=0.01)  # both commissions included
    assert _run(RISING, broker="gbm")["now"]["worst_fall_pct"] == pytest.approx(-0.29, abs=0.01)  # the commission


def test_the_backup_exports_the_investment_plan() -> None:
    from ops.backup_db import EXPORT_TABLES

    assert {"investment_plan", "investment_plan_targets"} <= set(EXPORT_TABLES)


def test_dividends_are_reinvested() -> None:
    paid = _run(FLAT, dividends=[(START + timedelta(days=i), D(1)) for i in range(15, DAYS, 30)], broker="gbm")
    assert paid["now"]["wins"] > paid["starts"] * 0.9


@pytest.mark.parametrize(("closes", "extra", "message"), [
    (FLAT[:100], {}, "No hay suficientes precios"),
    (FLAT, {"ticker": "^GSPC"}, "EE. UU."),
    (FLAT, {"broker": "bitso"}, "Bitso no opera"),
    (FLAT, {"amount": D(100), "broker": "ibkr"}, "comisión"),
])
def test_refuses_what_it_cannot_answer(closes, extra, message) -> None:
    with pytest.raises(DosingError, match=message):
        _run(closes, **extra)


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    for ticker, closes in {"ZZUS": RISING, "MXN=X": [20] * DAYS}.items():
        asset_id = repository.get_or_create_asset(ticker, asset_class="stock")
        repository.upsert_prices(asset_id, pd.DataFrame({
            "timestamp": pd.date_range(START, periods=DAYS, freq="D", tz="UTC"),
            "open": closes, "high": closes, "low": closes, "close": closes, "volume": [1] * DAYS,
        }))
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_runtime_scenario_compares_with_stored_prices(client: TestClient) -> None:
    body = {"ticker": " zzus ", "scenario": "lump", "amount_cents": 12_000_000, "months": 3,
            "cash_yield_pct": "0", "broker": "gbm"}
    response = client.post("/api/simulator/dosing", json=body)
    assert response.status_code == 200
    data = response.json()
    assert (data["ticker"], data["now"]["wins"], data["wait"]["wins"]) == ("ZZUS", data["starts"], 0)
    assert "no es una recomendación" in data["note"]

    missing = client.post("/api/simulator/dosing", json={**body, "ticker": "NOPE"})
    assert missing.status_code == 422 and "No hay precios guardados de NOPE" in missing.json()["detail"]
    assert client.post("/api/simulator/dosing", json={**body, "months": 1}).status_code == 422
