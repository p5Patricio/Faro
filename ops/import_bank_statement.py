"""Import bank-statement PDFs into a finance space.

Default is a DRY RUN preview; nothing is written without ``--apply``.

    python -m ops.import_bank_statement --bank bbva-nomina --space familia \\
        --account-name "BBVA Nómina" [--create-account --account-type debit] [--apply] file.pdf ...

Rows are keyed by a deterministic ``client_id``; rows already stored are left
untouched (a later categorization is never overwritten).
"""

from __future__ import annotations

import argparse
from datetime import datetime, time
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import psycopg

from brain.finance.currency import normalize_currency
from brain.finance.statements.bbva_nomina import (
    ParsedStatement,
    StatementMovement,
    StatementParseError,
    movement_client_id,
    parse_statement,
    read_pdf_words,
    validate_statement,
)
from brain.finance.transactions import FinanceValidationError, apply_transaction_base_amounts
from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository

SOURCE = "statement:bbva-nomina"
_TZ = ZoneInfo("America/Mexico_City")
_PARSERS = {"bbva-nomina": parse_statement}


def check_continuity(statements: list[ParsedStatement]) -> list[str]:
    """Gaps between consecutive statements (sorted by period)."""
    gaps = []
    for prev, cur in zip(statements, statements[1:], strict=False):
        if prev.summary.closing_cents != cur.summary.opening_cents:
            gaps.append(f"{prev.summary.period_end} -> {cur.summary.period_start}: opening balance != previous closing")
    return gaps


def build_row(account: dict[str, Any], m: StatementMovement) -> dict[str, Any]:
    notes = " ".join(p for p in (f"Tarjeta ****{m.card_last4}" if m.card_last4 else "", m.detail) if p)
    row: dict[str, Any] = {
        "client_id": movement_client_id(str(account["id"]), m),
        "account_id": account["id"],
        "category_id": None,
        "kind": m.kind,
        "amount_cents": m.amount_cents,
        "currency": normalize_currency(account["currency"]),
        "occurred_at": datetime.combine(m.operation_date, time(12), tzinfo=_TZ),
        "merchant": m.description,
        "notes": notes or None,
        "source": SOURCE,
    }
    apply_transaction_base_amounts(row, account=account, existing=None)
    return row


def _find_account(repo: LocalPostgresRepository, space: str, name: str) -> dict[str, Any] | None:
    return next((a for a in repo.get_finance_accounts(space) if a["name"].lower() == name.lower()), None)


def run(args: argparse.Namespace, repo: LocalPostgresRepository | None, out: Any = print) -> int:
    parser = _PARSERS[args.bank]
    statements: list[ParsedStatement] = []
    for path in args.pdfs:
        try:
            statements.append(parser(read_pdf_words(Path(path))))
        except StatementParseError as exc:
            out(f"{Path(path).name}: cannot parse ({exc})")
            return 1
    statements.sort(key=lambda s: s.summary.period_start)
    account = _find_account(repo, args.space, args.account_name) if repo else None
    failed = False
    for st in statements:
        s, problems = st.summary, validate_statement(st)
        failed |= bool(problems)
        new = sum(
            1 for m in st.movements
            if account is None or repo is None
            or repo.get_finance_transaction_by_client_id(movement_client_id(str(account["id"]), m), args.space) is None
        )
        out(f"{s.period_start}..{s.period_end}: cargos {s.withdrawals_count}, abonos {s.deposits_count}, "
            f"rows {len(st.movements)} (new {new}, existing {len(st.movements) - new}), "
            f"validation {'FAILED: ' + '; '.join(problems) if problems else 'ok'}")
    gaps = check_continuity(statements)
    for gap in gaps:
        out(f"continuity gap {gap}")
    out(f"continuity: {'ok' if not gaps else f'{len(gaps)} gap(s)'}")
    if failed:
        out("Refusing to import: at least one statement failed validation.")
        return 1
    if not args.apply:
        out("DRY RUN: nothing written (use --apply).")
        return 0
    if repo is None:
        out("database unavailable")
        return 1
    if account is None:
        if not args.create_account:
            out(f"Account not found in space {args.space}: pass --create-account.")
            return 1
        opening = args.opening_balance_cents
        if opening is None:
            opening = statements[0].summary.opening_cents
        account = repo.create_finance_account(args.account_name, args.account_type, args.currency, opening, args.space)
    created = 0
    for st in statements:
        rows = []
        for m in st.movements:
            row = build_row(account, m)
            if repo.get_finance_transaction_by_client_id(row["client_id"], args.space) is None:
                rows.append(row)
        created += repo.upsert_finance_transactions(rows, args.space)
    out(f"APPLIED: {created} new transaction(s) in space {args.space}.")
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--bank", choices=sorted(_PARSERS), required=True)
    p.add_argument("--space", required=True)
    p.add_argument("--account-name", required=True)
    p.add_argument("--create-account", action="store_true")
    p.add_argument("--account-type", default="debit", choices=["cash", "debit", "credit", "savings", "investment"])
    p.add_argument("--currency", default="MXN")
    p.add_argument("--opening-balance-cents", type=int, default=None,
                   help="default: the opening balance of the earliest statement")
    p.add_argument("--apply", action="store_true", help="write to the database (default: dry run)")
    p.add_argument("pdfs", nargs="+")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
            return run(args, LocalPostgresRepository(connection=connection))
    except FinanceValidationError as exc:
        print(f"error: {exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
