"""Auto-categorization (0021): rules, apply, trend and summary count."""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import app, get_repository
from collector.local_repository import LocalPostgresRepository


@pytest.fixture()
def client(repository: LocalPostgresRepository) -> Iterator[TestClient]:
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _cat(repository: LocalPostgresRepository, slug: str) -> str:
    return next(c["id"] for c in repository.get_finance_categories() if c["slug"] == slug)


def _account(db: psycopg.Connection, space: str) -> str:
    row = db.execute(
        "INSERT INTO finance_accounts (name, account_type, currency, space_id) "
        "VALUES ('Cuenta', 'cash', 'MXN', (SELECT id FROM finance_spaces WHERE slug = %s)) RETURNING id",
        (space,),
    ).fetchone()
    return str(row[0])


def _tx(db: psycopg.Connection, account: str, space: str, merchant: str, *, kind: str = "expense",
        day: str = "2026-09-10", cents: int = 1_000, category: str | None = None) -> str:
    row = db.execute(
        "INSERT INTO finance_transactions (client_id, account_id, category_id, kind, amount_cents, currency, "
        "amount_base_cents, occurred_at, merchant, space_id) VALUES (%s, %s, %s, %s, %s, 'MXN', %s, %s, %s, "
        "(SELECT id FROM finance_spaces WHERE slug = %s)) RETURNING id",
        (str(uuid.uuid4()), account, category, kind, cents, cents, f"{day}T12:00:00+00:00", merchant, space),
    ).fetchone()
    return str(row[0])


def _category_of(db: psycopg.Connection, tx_id: str) -> str | None:
    row = db.execute("SELECT category_id FROM finance_transactions WHERE id = %s", (tx_id,)).fetchone()
    return str(row[0]) if row[0] else None


def test_seed_rules_categorize_only_uncategorized_rows_and_keep_user_categories(
    client: TestClient, repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    acct = _account(db_connection, "familia")
    open_tx = _tx(db_connection, acct, "familia", "COSTCO GUANAJUATO 123")
    chosen = _tx(db_connection, acct, "familia", "COSTCO GUANAJUATO", category=_cat(repository, "ropa"))
    unknown = _tx(db_connection, acct, "familia", "TIENDITA RARA")
    result = client.post("/api/finance/categorize?space=familia").json()
    assert result == {"categorized": 1, "remaining": 1}
    assert _category_of(db_connection, open_tx) == _cat(repository, "alimentacion")
    assert _category_of(db_connection, chosen) == _cat(repository, "ropa")
    assert _category_of(db_connection, unknown) is None


def test_apply_respects_space_and_month(
    client: TestClient, repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    familia, personal = _account(db_connection, "familia"), _account(db_connection, "personal")
    other_space = _tx(db_connection, personal, "personal", "COSTCO")
    sep = _tx(db_connection, familia, "familia", "COSTCO", day="2026-09-10")
    oct_ = _tx(db_connection, familia, "familia", "COSTCO", day="2026-10-10")
    assert client.post("/api/finance/categorize?space=familia&month=2026-09").json()["categorized"] == 1
    assert _category_of(db_connection, sep) is not None
    assert _category_of(db_connection, oct_) is None and _category_of(db_connection, other_space) is None


def test_learned_rule_categorizes_matching_rows_and_beats_seed(
    client: TestClient, repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    acct = _account(db_connection, "familia")
    tx = _tx(db_connection, acct, "familia", "Tienda Doña Mary 7")
    body = {"pattern": "doña mary", "category_id": _cat(repository, "alimentacion"), "kind": None}
    response = client.put("/api/finance/category-rules?space=familia", json=body)
    assert response.status_code == 200 and response.json()["categorized"] == 1
    assert response.json()["rule"]["source"] == "learned" and response.json()["rule"]["pattern"] == "DONA MARY"
    assert _category_of(db_connection, tx) == _cat(repository, "alimentacion")
    seeded = _tx(db_connection, acct, "familia", "COSTCO SUR")
    # A learned rule for a seeded merchant wins over the seed (priority 10 < 100).
    client.put("/api/finance/category-rules?space=familia",
               json={"pattern": "costco", "category_id": _cat(repository, "ropa"), "kind": "expense"})
    assert _category_of(db_connection, seeded) == _cat(repository, "ropa")
    # Idempotent: the same rule again does not duplicate it, and other spaces do not see it.
    client.put("/api/finance/category-rules?space=familia", json=body)
    mine = [r for r in client.get("/api/finance/category-rules?space=familia").json() if r["source"] == "learned"]
    assert len(mine) == 2
    assert not [r for r in client.get("/api/finance/category-rules").json() if r["source"] == "learned"]


def test_rule_validation(client: TestClient) -> None:
    unknown = client.put("/api/finance/category-rules",
                         json={"pattern": "algo largo", "category_id": str(uuid.uuid4())})
    assert (unknown.status_code, unknown.json()["detail"]) == (422, "La categoría indicada no existe.")
    short = client.put("/api/finance/category-rules", json={"pattern": "a1", "category_id": str(uuid.uuid4())})
    assert short.status_code == 422


def test_trend_includes_empty_months_and_excludes_transfers_and_deleted(
    client: TestClient, db_connection: psycopg.Connection
) -> None:
    acct = _account(db_connection, "familia")
    _tx(db_connection, acct, "familia", "A", kind="income", day="2026-08-05", cents=9_000)
    _tx(db_connection, acct, "familia", "B", day="2026-10-05", cents=2_000)
    _tx(db_connection, acct, "familia", "C", kind="transfer", day="2026-10-06", cents=500)
    gone = _tx(db_connection, acct, "familia", "D", day="2026-10-07", cents=700)
    db_connection.execute("UPDATE finance_transactions SET deleted_at = now() WHERE id = %s", (gone,))
    months = client.get("/api/finance/trend?space=familia&months=3&end=2026-10").json()["months"]
    assert months == [
        {"month": "2026-08", "income_cents": 9_000, "expense_cents": 0},
        {"month": "2026-09", "income_cents": 0, "expense_cents": 0},
        {"month": "2026-10", "income_cents": 0, "expense_cents": 2_000},
    ]
    assert client.get("/api/finance/trend?months=25").status_code == 422


def test_summary_reports_uncategorized_count(
    client: TestClient, repository: LocalPostgresRepository, db_connection: psycopg.Connection
) -> None:
    acct = _account(db_connection, "familia")
    _tx(db_connection, acct, "familia", "X")
    _tx(db_connection, acct, "familia", "Y", category=_cat(repository, "ropa"))
    _tx(db_connection, acct, "familia", "Z", kind="transfer")
    summary = client.get("/api/finance/summary?space=familia&month=2026-09").json()
    assert summary["monthly_summary"]["uncategorized_count"] == 1


def test_endpoints_answer_503_until_0021_is_applied(repository: LocalPostgresRepository) -> None:
    repository.finance_category_rules_available = lambda: False  # type: ignore[method-assign]
    app.dependency_overrides[get_repository] = lambda: repository
    try:
        response = TestClient(app).post("/api/finance/categorize")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503 and "0021" in response.json()["detail"]


def test_backup_exports_the_rules_table() -> None:
    from ops.backup_db import EXPORT_TABLES

    assert "finance_category_rules" in EXPORT_TABLES
