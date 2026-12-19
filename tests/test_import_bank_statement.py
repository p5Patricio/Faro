"""Statement import CLI against the test database (synthetic statements only)."""

from __future__ import annotations

import argparse
from pathlib import Path

import psycopg
import pytest
from test_bbva_statement import ROWS, statement_pages

from collector.local_repository import LocalPostgresRepository
from ops import import_bank_statement as cli

PAGES = {"jan.pdf": statement_pages(ROWS, opening=0, month=1),
         "feb.pdf": statement_pages(ROWS, opening=0 + 50_000 - 42_345, month=2)}


@pytest.fixture(autouse=True)
def fake_pdfs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli, "read_pdf_words", lambda path: PAGES[Path(path).name])


def _args(*extra: str, files: tuple[str, ...] = ("feb.pdf", "jan.pdf")) -> argparse.Namespace:
    return cli.parse_args(["--bank", "bbva-nomina", "--space", "familia", "--account-name", "Cuenta Prueba",
                           "--create-account", *extra, *files])


def _count(db: psycopg.Connection) -> tuple[int, int]:
    return db.execute("SELECT (SELECT count(*) FROM finance_transactions WHERE source = %s), "
                      "(SELECT count(*) FROM finance_accounts WHERE name = 'Cuenta Prueba')",
                      (cli.SOURCE,)).fetchone()  # type: ignore[return-value]


def test_dry_run_writes_nothing(repository: LocalPostgresRepository, db_connection: psycopg.Connection) -> None:
    lines: list[str] = []
    assert cli.run(_args(), repository, lines.append) == 0
    assert _count(db_connection) == (0, 0)
    assert any("DRY RUN" in line for line in lines) and any("continuity: ok" in line for line in lines)


def test_apply_twice_creates_rows_once(repository: LocalPostgresRepository, db_connection: psycopg.Connection) -> None:
    assert cli.run(_args("--apply"), repository, lambda _: None) == 0
    assert _count(db_connection) == (6, 1)
    row = db_connection.execute("SELECT amount_base_cents, category_id, notes FROM finance_transactions "
                                "WHERE merchant = 'TIENDA UNO' LIMIT 1").fetchone()
    assert row[0] == 30_000 and row[1] is None and "1111" in row[2]
    lines: list[str] = []
    assert cli.run(_args("--apply"), repository, lines.append) == 0
    assert _count(db_connection) == (6, 1) and any("0 new" in line for line in lines)


def test_account_creation_is_idempotent_and_scoped_by_space(repository: LocalPostgresRepository) -> None:
    first = repository.create_finance_account("Cuenta Prueba", "debit", "MXN", 5, "familia")
    assert repository.create_finance_account("cuenta prueba", "debit", "MXN", 9, "familia")["id"] == first["id"]
    assert repository.create_finance_account("Cuenta Prueba", "debit", "MXN", 5, "personal")["id"] != first["id"]


def test_continuity_gap_is_reported_and_failed_validation_blocks_apply(
        repository: LocalPostgresRepository, db_connection: psycopg.Connection) -> None:
    PAGES["gap.pdf"] = statement_pages(ROWS, opening=7, month=3)
    lines: list[str] = []
    assert cli.run(_args(files=("jan.pdf", "gap.pdf")), repository, lines.append) == 0
    assert any("continuity gap" in line for line in lines)
    PAGES["bad.pdf"] = statement_pages(ROWS, closing=1, month=4)
    assert cli.run(_args("--apply", files=("jan.pdf", "bad.pdf")), repository, lambda _: None) == 1
    assert _count(db_connection) == (0, 0)
