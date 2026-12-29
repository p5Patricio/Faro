"""Local backup and export of the Faro database (decision D12: nothing leaves
the machine).

Usage::

    .venv/bin/python -m ops.backup_db --dest /mnt/c/Respaldos/Faro [--keep 14] [--no-dump] [--no-json]

``--dest`` and ``--pg-dump`` default to ``FARO_BACKUP_DIR`` and ``PG_DUMP_PATH``
(environment or ``.env``), which is how ``faro-backup.timer`` runs it.

Writes, inside ``--dest``, one timestamped folder per run::

    faro-20261003-062000/
      faro.dump             # pg_dump custom format (restore with pg_restore)
      json/<table>.json     # personal tables, one JSON array each

and then deletes the oldest ``faro-*`` backups beyond ``--keep``. Only folders
and files this script named are ever touched.

When ``FARO_BACKUP_PASSPHRASE`` is set (environment or ``.env``), the folder is
built in a temporary directory outside ``--dest``, packed as a tar archive and
encrypted with ``gpg --symmetric`` (AES-256); only ``faro-<timestamp>.tar.gpg``
reaches ``--dest``, so a cloud-synced folder never sees the plaintext. The
passphrase reaches ``gpg`` through stdin, never the command line. Keep a copy
of the passphrase outside this machine: without it the backups cannot be read.

Decrypt::

    gpg --decrypt faro-20261003-062000.tar.gpg | tar -x

The DSN is resolved like ``db.migrate`` (``LOCAL_DATABASE_URL`` from the
environment or ``.env``). The password reaches ``pg_dump`` through the
``PGPASSWORD`` environment variable, never the command line, and is never
printed.

Restore (into an EMPTY database)::

    createdb faro_restaurada
    pg_restore --no-owner -d faro_restaurada faro.dump
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from collections.abc import Callable, Sequence
from datetime import datetime
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from db.migrate import resolve_dsn
from db.query import scalar, split_password

FOLDER_PREFIX = "faro-"
ENCRYPTED_SUFFIX = ".tar.gpg"

# The user's own records: what cannot be re-downloaded from a market data source.
EXPORT_TABLES: tuple[str, ...] = (
    "finance_spaces",
    "finance_accounts",
    "finance_categories",
    "finance_category_rules",
    "finance_transactions",
    "finance_budgets",
    "finance_net_worth_snapshots",
    "finance_net_worth_items",
    "finance_recurring_bills",
    "finance_recurring_bill_payments",
    "finance_goals",
    "investment_accounts",
    "investment_manual_prices",
    "investment_transactions",
    "investment_decisions",
    "investment_plan",
    "investment_plan_targets",
    "cfdi_documents",
    "retention_documents",
    "risk_profiles",
)

Runner = Callable[..., subprocess.CompletedProcess]


def find_tool(name: str, windows_pattern: str) -> str:
    """``name`` when it is on the PATH; otherwise, on Windows, its newest copy
    under Program Files (scheduled tasks do not get Git Bash's PATH)."""
    if shutil.which(name) or os.name != "nt":
        return name
    found = Path(os.environ.get("ProgramFiles", r"C:\Program Files")).glob(windows_pattern)
    newest = max(found, key=lambda path: [int(part) for part in path.parts if part.isdigit()], default=None)
    return str(newest) if newest else name


def pg_dump_command(dsn: str, output: Path, pg_dump: str = "pg_dump") -> tuple[list[str], dict[str, str]]:
    """The ``pg_dump`` argv and the extra environment, with the password moved
    out of the connection string into ``PGPASSWORD``."""
    params, env = split_password(conninfo_to_dict(dsn))
    return [pg_dump, "--format=custom", "--no-owner", f"--file={output}", f"--dbname={make_conninfo(**params)}"], env


def export_tables(
    connection: psycopg.Connection, folder: Path, tables: Sequence[str] = EXPORT_TABLES
) -> dict[str, int]:
    """One JSON array per existing table. ``row_to_json`` keeps ``numeric`` and
    dates exactly as Postgres prints them (no float round trip). A table whose
    migration is not applied is skipped."""
    folder.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    for table in tables:
        exists = scalar(connection, "SELECT to_regclass(%s) IS NOT NULL", (table,))
        if not exists:
            continue
        query = sql.SQL("SELECT coalesce(json_agg(row_to_json(t)), '[]'::json)::text FROM {} t").format(
            sql.Identifier(table)
        )
        rows = scalar(connection, query)
        (folder / f"{table}.json").write_text(rows, encoding="utf-8")
        counts[table] = len(json.loads(rows))
    return counts


def prune(dest: Path, keep: int) -> list[Path]:
    """Delete the oldest backups (folders or encrypted archives) beyond ``keep``
    (names sort by time)."""
    backups = sorted(
        path for path in dest.iterdir()
        if path.name.startswith(FOLDER_PREFIX) and (path.is_dir() or path.name.endswith(ENCRYPTED_SUFFIX))
    )
    removed = backups[: max(len(backups) - keep, 0)]
    for path in removed:
        shutil.rmtree(path) if path.is_dir() else path.unlink()
    return removed


def encrypt_folder(folder: Path, output: Path, passphrase: str, gpg: str, runner: Runner) -> str | None:
    """Pack ``folder`` as tar and encrypt it into ``output``; the error text, or None."""
    archive = folder.with_name(folder.name + ".tar")
    with tarfile.open(archive, "w") as tar:
        tar.add(folder, arcname=folder.name)
    return encrypt_file(archive, output, passphrase, gpg, runner)


def encrypt_file(source: Path, output: Path, passphrase: str, gpg: str, runner: Runner) -> str | None:
    """Encrypt ``source`` into ``output`` (gpg, AES-256); the error text, or None."""
    partial = output.with_name(output.name + ".part")
    argv = [gpg, "--batch", "--yes", "--pinentry-mode", "loopback", "--passphrase-fd", "0",
            "--symmetric", "--cipher-algo", "AES256", "--output", str(partial), str(source)]
    completed = runner(argv, input=passphrase, capture_output=True, text=True)
    if completed.returncode != 0:
        partial.unlink(missing_ok=True)
        return (completed.stderr or "").strip()[-500:]
    partial.replace(output)
    return None


def run_backup(
    dsn: str,
    dest: Path,
    *,
    keep: int = 14,
    dump: bool = True,
    export_json: bool = True,
    pg_dump: str = "pg_dump",
    now: datetime | None = None,
    runner: Runner = subprocess.run,
    passphrase: str | None = None,
    gpg: str = "gpg",
) -> dict:
    name = f"{FOLDER_PREFIX}{(now or datetime.now()):%Y%m%d-%H%M%S}"
    if not passphrase:
        return _build_backup(dsn, dest / name, dest, keep=keep, dump=dump, export_json=export_json,
                             pg_dump=pg_dump, runner=runner)
    output = dest / f"{name}{ENCRYPTED_SUFFIX}"
    if output.exists():
        raise FileExistsError(output.name)
    with tempfile.TemporaryDirectory(prefix="faro-backup-") as staging:
        folder = Path(staging) / name
        report = _build_backup(dsn, folder, None, keep=keep, dump=dump, export_json=export_json,
                               pg_dump=pg_dump, runner=runner)
        if report["status"] != "ok":
            return {**report, "folder": None}
        error = encrypt_folder(folder, output, passphrase, gpg, runner)
    if error is not None:
        return {**report, "folder": None, "status": "failed", "reason": "gpg_failed", "stderr": error}
    report.update(folder=None, archive=str(output), encrypted=True,
                  pruned=[path.name for path in prune(dest, keep)])
    return report


def _build_backup(
    dsn: str, folder: Path, prune_dest: Path | None, *, keep: int, dump: bool, export_json: bool,
    pg_dump: str, runner: Runner,
) -> dict:
    folder.mkdir(parents=True, exist_ok=False)
    report: dict = {"folder": str(folder)}
    if dump:
        argv, extra_env = pg_dump_command(dsn, folder / "faro.dump", pg_dump)
        completed = runner(argv, env={**os.environ, **extra_env}, capture_output=True, text=True)
        if completed.returncode != 0:
            report["status"] = "failed"
            report["reason"] = "pg_dump_failed"
            report["stderr"] = (completed.stderr or "").strip()[-500:]
            return report
        report["dump"] = "faro.dump"
    if export_json:
        with psycopg.connect(dsn) as connection:
            report["json_rows"] = export_tables(connection, folder / "json")
    if prune_dest is not None:
        report["pruned"] = [path.name for path in prune(prune_dest, keep)]
    report["status"] = "ok"
    return report


def main(argv: Sequence[str] | None = None) -> int:
    # faro-backup.service passes --pg-dump /usr/bin/pg_dump and relies on
    # FARO_BACKUP_DIR (and optional PG_DUMP_PATH) from the environment or .env.
    load_dotenv()
    parser = argparse.ArgumentParser(description="Respaldo local de la base de datos de Faro")
    parser.add_argument(
        "--dest", type=Path, default=os.getenv("FARO_BACKUP_DIR") or None,
        help="Carpeta local donde guardar los respaldos (default: FARO_BACKUP_DIR)",
    )
    parser.add_argument("--keep", type=int, default=14, help="Cuántos respaldos conservar (default 14)")
    parser.add_argument("--no-dump", action="store_true", help="Solo exportar JSON")
    parser.add_argument("--no-json", action="store_true", help="Solo pg_dump")
    parser.add_argument(
        "--pg-dump", default=os.getenv("PG_DUMP_PATH") or find_tool("pg_dump", "PostgreSQL/*/bin/pg_dump.exe"),
        help="Ruta a pg_dump si no está en el PATH (default: PG_DUMP_PATH)",
    )
    args = parser.parse_args(argv)
    if args.dest is None:
        parser.error("--dest or FARO_BACKUP_DIR is required")
    if os.name == "nt" and re.match("/(?!/)", args.dest.as_posix()):  # //server/share is fine
        # Windows would silently create C:\mnt\c\... instead.
        parser.error(f"{args.dest.as_posix()} is a Linux folder; set FARO_BACKUP_DIR to a Windows one")
    if args.keep < 1:
        parser.error("--keep must be at least 1")
    args.dest.mkdir(parents=True, exist_ok=True)
    try:
        report = run_backup(
            resolve_dsn(), args.dest, keep=args.keep, dump=not args.no_dump, export_json=not args.no_json,
            pg_dump=args.pg_dump, passphrase=os.getenv("FARO_BACKUP_PASSPHRASE") or None,
            gpg=find_tool("gpg", "Git/usr/bin/gpg.exe"),
        )
    except (OSError, RuntimeError, psycopg.Error) as error:
        # Only the error type: a connection error message can echo the DSN.
        report = {"status": "failed", "reason": type(error).__name__}
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report.get("status") == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
