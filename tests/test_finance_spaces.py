"""Finance spaces (0020): 'personal' and 'familia' never see each other's records."""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from collector.local_repository import LocalPostgresRepository

BILL = {"name": "Netflix", "amount_cents": 19_900, "currency": "MXN", "frequency": "monthly",
        "anchor_due_date": "2026-01-05", "reminder_days_before": 3, "is_active": True}


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _category(repository: LocalPostgresRepository) -> str:
    return next(c["id"] for c in repository.get_finance_categories() if c["slug"] == "alimentacion")


def _account(db: psycopg.Connection, space: str, name: str = "Cuenta") -> str:
    row = db.execute(
        "INSERT INTO finance_accounts (name, account_type, currency, space_id) "
        "VALUES (%s, 'cash', 'MXN', (SELECT id FROM finance_spaces WHERE slug = %s)) RETURNING id",
        (name, space),
    ).fetchone()
    return str(row[0])


def _tx(account_id: str, client_id: str | None = None) -> dict:
    return {"client_id": client_id or str(uuid.uuid4()), "account_id": account_id, "kind": "expense",
            "amount_cents": 5_000, "currency": "MXN", "occurred_at": "2026-09-10T12:00:00+00:00"}


def test_spaces_list_has_both_and_default_is_personal(client: TestClient) -> None:
    assert client.get("/api/finance/spaces").json() == [
        {"slug": "personal", "name": "Mis finanzas"}, {"slug": "familia", "name": "Mis papás"}]


def test_unknown_space_is_404(client: TestClient) -> None:
    response = client.get("/api/finance/goals?space=nadie")
    assert (response.status_code, response.json()["detail"]) == (404, "No existe ese espacio.")


def test_transactions_stay_in_their_space(client: TestClient, db_connection: psycopg.Connection) -> None:
    familia, personal = _account(db_connection, "familia"), _account(db_connection, "personal", "Otra")
    assert client.put("/api/finance/transactions?space=familia", json=_tx(familia)).status_code == 200
    assert client.get("/api/finance/transactions").json() == []
    assert len(client.get("/api/finance/transactions?space=familia").json()) == 1
    # An account of the other space does not exist for this one.
    cross = client.put("/api/finance/transactions", json=_tx(familia))
    assert (cross.status_code, cross.json()["detail"]) == (422, "La cuenta indicada no existe.")
    assert client.put("/api/finance/transactions", json=_tx(personal)).status_code == 200
    assert [a["name"] for a in client.get("/api/finance/accounts?space=familia").json()] == ["Cuenta"]


def test_budget_per_category_and_month_is_allowed_in_both_spaces(
    client: TestClient, repository: LocalPostgresRepository
) -> None:
    body = {"category_id": _category(repository), "period_month": "2026-09-01", "limit_cents": 100, "currency": "MXN"}
    assert client.put("/api/finance/budgets", json=body).status_code == 200
    assert client.put("/api/finance/budgets?space=familia", json={**body, "limit_cents": 900}).status_code == 200
    assert [b["limit_cents"] for b in client.get("/api/finance/budgets?month=2026-09").json()] == [100]
    assert [b["limit_cents"] for b in client.get("/api/finance/budgets?month=2026-09&space=familia").json()] == [900]


def test_recurring_bills_and_goals_are_scoped_and_foreign_ids_are_not_found(client: TestClient) -> None:
    bill = client.put("/api/finance/recurring-bills?space=familia", json=BILL).json()
    assert client.get("/api/finance/recurring-bills").json() == []
    assert client.put("/api/finance/recurring-bills", json={**BILL, "id": bill["id"]}).status_code == 404
    pay = {"bill_id": bill["id"], "due_date": bill["next_due_date"], "status": "paid"}
    assert client.put("/api/finance/recurring-bills/payments", json=pay).status_code == 404
    assert client.put("/api/finance/recurring-bills/payments?space=familia", json=pay).status_code == 200
    goal = {"name": "Viaje", "target_amount_cents": 1000, "currency": "MXN"}
    created = client.put("/api/finance/goals?space=familia", json=goal).json()
    assert client.get("/api/finance/goals").json() == []
    assert client.put("/api/finance/goals", json={**goal, "id": created["id"]}).status_code == 404


def test_net_worth_and_summary_follow_the_space(client: TestClient) -> None:
    item = {"is_asset": True, "label": "Caja", "amount_cents": 700, "currency": "MXN"}
    snap = {"snapshot_date": "2026-09-01", "items": [item]}
    assert client.put("/api/finance/net-worth?space=familia", json=snap).status_code == 200
    assert client.get("/api/finance/net-worth").json() == []
    assert client.get("/api/finance/summary?space=familia").json()["net_worth"]["net_worth_cents"] == 700
    assert client.get("/api/finance/summary").json()["net_worth"]["net_worth_cents"] is None


def test_existing_rows_land_in_personal_and_a_second_application_is_a_no_op(
    db_connection: psycopg.Connection,
) -> None:
    from pathlib import Path

    # A raw insert that predates spaces (no space_id) is a 'personal' row, as the backfill makes old rows.
    db_connection.execute("INSERT INTO finance_goals (name, target_amount_cents, currency) VALUES ('Vieja', 1, 'MXN')")
    slug = db_connection.execute(
        "SELECT s.slug FROM finance_goals g JOIN finance_spaces s ON s.id = g.space_id WHERE g.name = 'Vieja'"
    ).fetchone()[0]
    assert slug == "personal"
    sql_file = Path(__file__).resolve().parents[1] / "db" / "migrations" / "0020_finance_spaces.sql"
    db_connection.execute(sql_file.read_text(encoding="utf-8"))
    assert db_connection.execute("SELECT count(*) FROM finance_spaces").fetchone()[0] == 2


def test_finance_routes_answer_503_until_the_migration_is_applied(repository: LocalPostgresRepository) -> None:
    repository.finance_spaces_available = lambda: False  # type: ignore[method-assign]
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        response = TestClient(app).get("/api/finance/goals")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503 and "0020" in response.json()["detail"]


def test_backup_exports_the_spaces_table() -> None:
    from ops.backup_db import EXPORT_TABLES

    assert "finance_spaces" in EXPORT_TABLES


def test_bills_and_payments_cannot_link_records_of_the_other_space(
    client: TestClient, db_connection: psycopg.Connection
) -> None:
    personal_account = _account(db_connection, "personal", "Mía")
    linked = client.put("/api/finance/recurring-bills?space=familia", json={**BILL, "account_id": personal_account})
    assert linked.status_code == 422
    assert linked.json()["detail"] == "La cuenta indicada no existe."

    personal_tx = client.put("/api/finance/transactions", json=_tx(personal_account)).json()
    bill = client.put("/api/finance/recurring-bills?space=familia", json=BILL).json()
    pay = {
        "bill_id": bill["id"],
        "due_date": bill["next_due_date"],
        "status": "paid",
        "transaction_id": personal_tx["id"],
    }
    response = client.put("/api/finance/recurring-bills/payments?space=familia", json=pay)
    assert response.status_code == 422
    assert response.json()["detail"] == "La transacción indicada no existe."
