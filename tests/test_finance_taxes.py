from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers import finance as finance_router
from brain.finance.deductions import deduction_cap, used_deductions
from brain.finance.tax_config import _read, calendar_years, parameter, upcoming_events
from collector.local_repository import LocalPostgresRepository

FIXTURE = (Path(__file__).parent / "fixtures" / "cfdi40_honorarios.xml").read_text(encoding="utf-8")
STATUSES = {"VERIFICADO", "REPORTADO", "INFERIDO", "NO_VERIFICADO"}


@pytest.mark.parametrize("year", calendar_years())
def test_calendar_files_are_complete_and_never_invent_a_date(year: int) -> None:
    for event in _read(f"calendario-{year}.yaml")["events"]:
        assert event["title"] and event["source_url"].startswith("https://")
        assert event["kind"] in {"fiscal", "macro"} and event["status"] in STATUSES
        if event["date"] is None:
            assert event["status"] != "VERIFICADO"
        else:
            assert event["date"].year == year
            assert event["date"].weekday() < 5 or "domingo" in event["title"]


def test_upcoming_events_cross_the_year_and_skip_undated_ones() -> None:
    events = upcoming_events(date(2026, 12, 17), 40)
    assert [(e["date"], e["days_left"]) for e in events] == [
        (date(2026, 12, 17), 0), (date(2026, 12, 17), 0), (date(2026, 12, 21), 4),
        (date(2027, 1, 18), 32),
    ]


def test_cap_is_the_lesser_of_the_two_limits() -> None:
    uma = Decimal("42794.64")
    low = deduction_cap(50_000_000, uma, Decimal(5), Decimal(15))
    assert (low["cap_cents"], low["limited_by"]) == (7_500_000, "ingresos")
    high = deduction_cap(500_000_000, uma, Decimal(5), Decimal(15))
    assert (high["cap_cents"], high["limited_by"]) == (21_397_320, "uma")


def _invoice(use: str, cents: int, **over) -> dict:
    return {"uso_cfdi": use, "total_cents": cents, "invoice_type": "I", "currency": "MXN", "payment_form": "03", **over}


def test_only_uses_under_the_general_cap_take_it_up() -> None:
    result = used_deductions([
        _invoice("D01", 100), _invoice("D07", 50), _invoice("D10", 900), _invoice("D06", 800), _invoice("G03", 700),
        _invoice("D01", 30, payment_form="01"), _invoice("D01", 20, invoice_type="E"),
        _invoice("D01", 9, currency="USD"),
    ])
    assert (result["used_cents"], result["cash_excluded_cents"], result["other_currency_count"]) == (150, 30, 1)
    outside = {row["uso_cfdi"] for row in result["by_use"] if row["outside_cap_reason"]}
    assert outside == {"D06", "D10"}


@pytest.fixture
def client(repository: LocalPostgresRepository, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    monkeypatch.setattr(finance_router, "_today", lambda: date(2026, 12, 15))
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_scenario_import_an_invoice_and_see_what_is_left(client: TestClient) -> None:
    client.put("/api/finance/cfdi", json={"xml": FIXTURE})
    body = client.post("/api/finance/deductions", json={"year": 2026, "total_income_cents": 50_000_000}).json()
    assert (body["used_cents"], body["remaining_cents"]) == (100_000, 7_400_000)
    assert {row["status"] for row in body["sources"]} == {"verificado", "ambiguo"}

    unknown = client.post("/api/finance/deductions", json={"year": 2020, "total_income_cents": 1}).json()
    assert unknown["cap"] is None and "2020" in unknown["reason"]
    assert parameter(2020, "uma_anual") is None

    calendar = client.get("/api/finance/tax-calendar", params={"days": 10}).json()
    assert calendar["events"][0]["days_left"] == 2 and 2027 in calendar["years_loaded"]
