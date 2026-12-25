from __future__ import annotations

import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from api.routers import finance as finance_router
from brain.finance.discrepancy import net_invested_cents
from brain.finance.personal_inflation import personal_inflation
from brain.finance.stress import run_drill, worst_fall
from collector.cfdi_repository import CfdiRepository
from collector.local_repository import LocalPostgresRepository

TODAY = date(2026, 12, 15)
FIXTURE = (Path(__file__).parent / "fixtures" / "cfdi40_honorarios.xml").read_text(encoding="utf-8")


def _drill(**over: int) -> dict:
    return run_drill(**{
        "cash_cents": 300, "investments_cents": 200, "income_cents": 100, "spending_cents": 100,
        "extra_expense_cents": 0, "income_drop_pct": 100, "months_without_income": 24, "market_drop_pct": 50, **over,
    })


def test_cash_goes_first_then_investments_at_their_fallen_value() -> None:
    result = _drill()
    # 300 in cash pays 3 months; 200 invested is worth 100 after the fall and pays the 4th.
    assert (result["first_sale_month"], result["sold_cents"], result["runs_out_month"]) == (4, 100, 5)
    assert result["timeline"][-1] == {"month": 5, "cash_cents": 0, "investments_cents": 0}


def test_income_recovers_after_the_gap_and_a_surprise_expense_hits_at_once() -> None:
    assert _drill(months_without_income=3)["runs_out_month"] is None
    assert _drill(extra_expense_cents=500)["runs_out_month"] == 0


def test_worst_fall_is_measured_from_the_previous_peak() -> None:
    days = [TODAY + timedelta(days=i) for i in range(5)]
    result = worst_fall(zip(days, map(Decimal, (100, 120, 60, 130, 117)), strict=True))
    assert result == {"fall_pct": 50.0, "peak_on": days[1], "low_on": days[2], "since": days[0]}
    assert worst_fall([]) is None


def _invoice(day: date, prices: dict[str, int], **over) -> dict:
    concepts = [{"descripcion": name, "clave_unidad": "H87", "cantidad": "2", "importe_cents": price * 2}
                for name, price in prices.items()]
    return {"issued_at": datetime(day.year, day.month, day.day, tzinfo=UTC), "invoice_type": "I", "currency": "MXN",
            "issuer_rfc": "AAA010101AAA", "issuer_name": "TIENDA", "concepts": concepts, **over}


def test_inflation_weighs_repeated_products_by_last_years_spending() -> None:
    old = {"Café": 3000, "Pan": 1000, "Leche": 1000, "Arroz": 1000, "Jabón": 1000, "Caja": 100, "Solo antes": 2000}
    new = {"CAFE ": 3600, "Pan": 1000, "Leche": 1000, "Arroz": 1000, "Jabón": 1000, "Caja": 1000}
    legacy = _invoice(date(2026, 5, 1), {"Pan": 9000})
    del legacy["concepts"][0]["cantidad"]
    result = personal_inflation(
        [_invoice(date(2025, 6, 1), old), _invoice(date(2026, 6, 1), new), legacy,
         _invoice(date(2026, 6, 1), {"Pan": 9000}, currency="USD")], TODAY)

    # Coffee (3000 of a 7000 basket) rose 20 %: 600 / 7000 = 8.6 %. The box is another presentation.
    assert (result["inflation_pct"], result["products_count"]) == (8.6, 5)
    assert (result["different_presentation_count"], result["without_quantity_count"]) == (1, 1)
    assert result["coverage_pct"] == 76.9  # 7000 of 9100


def test_inflation_is_not_reported_with_few_products() -> None:
    result = personal_inflation([_invoice(date(2025, 6, 1), {"Pan": 1}), _invoice(date(2026, 6, 1), {"Pan": 2})], TODAY)
    assert (result["data_sufficient"], result["inflation_pct"]) == (False, None)


def test_net_invested_subtracts_sales_and_converts_with_each_rate() -> None:
    def operation(kind: str, amount: int, day: date = TODAY) -> dict:
        return {"kind": kind, "trade_date": day, "amount_cents": amount, "fee_cents": 10, "fx_rate_to_mxn": Decimal(20)}

    rows = [operation("buy", 1000), operation("sell", 400), operation("buy", 5000, date(2025, 1, 1))]
    assert net_invested_cents(rows, 2026) == (1010 - 390) * 20
    assert net_invested_cents(rows[1:2], 2026) == 0


@pytest.fixture
def client(repository: LocalPostgresRepository, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    monkeypatch.setattr(finance_router, "_today", lambda: TODAY)
    yield TestClient(app)
    app.dependency_overrides.clear()


def _record(client: TestClient, account: str, kind: str, cents: int, day: str, category: str | None = None) -> None:
    response = client.put("/api/finance/transactions", json={
        "client_id": str(uuid.uuid4()), "account_id": account, "category_id": category, "kind": kind,
        "amount_cents": cents, "currency": "MXN", "occurred_at": f"{day}T12:00:00+00:00",
    })
    assert response.status_code == 200


def test_crisis_uses_recorded_averages_and_says_what_is_missing(
    client: TestClient, repository: LocalPostgresRepository, make_finance_account: Callable[[str, str], str]
) -> None:
    empty = client.post("/api/finance/crisis", json={}).json()
    assert empty["data_sufficient"] is False and "patrimonio" in empty["reason"]

    account = make_finance_account("Cuenta de prueba", "MXN")
    food = next(c["id"] for c in repository.get_finance_categories() if c["slug"] == "alimentacion")
    for day in range(1, 6):
        _record(client, account, "expense", 10_000, f"2026-11-0{day}", food)
    _record(client, account, "expense", 50_000, "2026-11-10")
    client.put("/api/finance/net-worth", json={"snapshot_date": "2026-12-01", "items": [
        {"label": "Ahorro", "item_type": "savings", "is_asset": True, "amount_cents": 200_000, "currency": "MXN"}]})

    body = client.post("/api/finance/crisis", json={"months_without_income": 24}).json()
    assert body["data_sufficient"] is True
    assert (body["usual"]["spending_cents"], body["usual"]["runs_out_month"]) == (100_000, 3)
    assert (body["essentials"]["spending_cents"], body["essentials"]["runs_out_month"]) == (50_000, 5)


def test_discrepancy_ignores_transfers_and_other_years(
    client: TestClient, make_finance_account: Callable[[str, str], str]
) -> None:
    account = make_finance_account("Cuenta de prueba", "MXN")
    _record(client, account, "expense", 70_000, "2026-03-01")
    _record(client, account, "income", 60_000, "2026-03-02")
    _record(client, account, "transfer", 900_000, "2026-03-03")
    _record(client, account, "expense", 900_000, "2025-03-01")

    body = client.post("/api/finance/fiscal-discrepancy", json={"year": 2026, "declared_income_cents": 50_000}).json()
    assert (body["outflows_cents"], body["difference_cents"], body["outflows_exceed_income"]) == (70_000, 20_000, True)
    assert (body["recorded_income_cents"], body["net_invested_cents"]) == (60_000, 0)


def test_importing_again_completes_an_old_invoice_without_quantities(
    client: TestClient, repository: LocalPostgresRepository, db_connection
) -> None:
    client.put("/api/finance/cfdi", json={"xml": FIXTURE})
    db_connection.execute("UPDATE cfdi_documents SET concepts = '[{\"descripcion\": \"x\", \"importe_cents\": 1}]'")
    assert client.get("/api/finance/personal-inflation").json()["without_quantity_count"] == 1

    assert client.put("/api/finance/cfdi", json={"xml": FIXTURE}).json()["created"] is False
    (stored,) = CfdiRepository(connection=repository.connection).get_documents(2026)
    assert stored["concepts"][0]["cantidad"] == "1"
    assert client.get("/api/finance/personal-inflation").json()["without_quantity_count"] == 0
