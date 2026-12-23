from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import tarfile
from datetime import datetime
from pathlib import Path

import psycopg
import pytest

import ops.backup_db as backup_db
from ops.backup_db import export_tables, pg_dump_command, prune, run_backup


def test_scheduled_run_takes_folder_and_pg_dump_from_the_environment(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls = {}
    monkeypatch.setattr(backup_db, "load_dotenv", lambda: None)
    monkeypatch.setattr(backup_db, "resolve_dsn", lambda: "postgresql://u@localhost/x")
    monkeypatch.setattr(
        backup_db,
        "run_backup",
        lambda dsn, dest, **kw: calls.update(dest=dest, **kw) or {"status": "ok"},
    )
    monkeypatch.setenv("FARO_BACKUP_DIR", str(tmp_path))
    monkeypatch.setenv("PG_DUMP_PATH", r"C:\pg\bin\pg_dump.exe")

    assert backup_db.main([]) == 0
    assert calls["dest"] == tmp_path and calls["pg_dump"] == r"C:\pg\bin\pg_dump.exe"

    monkeypatch.delenv("FARO_BACKUP_DIR")
    with pytest.raises(SystemExit):
        backup_db.main([])


def test_password_goes_to_the_environment_not_the_command_line(tmp_path: Path) -> None:
    argv, env = pg_dump_command("postgresql://faro:s3cret@localhost:5432/faro", tmp_path / "faro.dump")

    assert env == {"PGPASSWORD": "s3cret"}
    assert not any("s3cret" in part for part in argv)
    assert "--format=custom" in argv


def test_prune_keeps_the_newest_backups_and_ignores_other_folders(tmp_path: Path) -> None:
    for name in ("faro-20261001-062000", "faro-20261002-062000", "faro-20261003-062000", "mis-fotos"):
        (tmp_path / name).mkdir()

    removed = prune(tmp_path, keep=2)

    assert [path.name for path in removed] == ["faro-20261001-062000"]
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        "faro-20261002-062000",
        "faro-20261003-062000",
        "mis-fotos",
    ]


def test_export_writes_existing_tables_with_exact_numerics(db_connection: psycopg.Connection, tmp_path: Path) -> None:
    db_connection.execute(
        "INSERT INTO finance_accounts (name, account_type, currency) VALUES ('Respaldo', 'cash', 'USD')"
    )

    counts = export_tables(db_connection, tmp_path, tables=("finance_accounts", "no_such_table"))

    rows = json.loads((tmp_path / "finance_accounts.json").read_text(encoding="utf-8"))
    assert counts["finance_accounts"] == len(rows) and "no_such_table" not in counts
    assert any(row["name"] == "Respaldo" for row in rows)


def test_a_failed_dump_is_reported_without_exporting(tmp_path: Path) -> None:
    def failing_runner(argv, **kwargs):
        return subprocess.CompletedProcess(argv, 1, stdout="", stderr="pg_dump: error: connection refused")

    report = run_backup(
        "postgresql://u:p@localhost/x", tmp_path, now=datetime(2026, 10, 3, 6, 20), runner=failing_runner
    )

    assert report["status"] == "failed" and report["reason"] == "pg_dump_failed"
    assert "json_rows" not in report


@pytest.mark.skipif(shutil.which("gpg") is None, reason="gpg not installed")
def test_encrypted_backup_leaves_only_the_archive_and_decrypts(tmp_path: Path) -> None:
    def runner(argv, **kwargs):
        if argv[0] == "pg_dump":
            Path(next(a for a in argv if a.startswith("--file=")).split("=", 1)[1]).write_bytes(b"PGDMP-synthetic")
            return subprocess.CompletedProcess(argv, 0, stdout="", stderr="")
        return subprocess.run(argv, **kwargs)
    (tmp_path / "faro-20261001-210000").mkdir()

    report = run_backup("postgresql://u@localhost/x", tmp_path, keep=1, export_json=False, runner=runner,
                        now=datetime(2026, 10, 3, 21, 0), passphrase="synthetic passphrase")

    archive = tmp_path / "faro-20261003-210000.tar.gpg"
    assert report["status"] == "ok" and report["encrypted"] is True
    assert report["pruned"] == ["faro-20261001-210000"]
    assert sorted(path.name for path in tmp_path.iterdir()) == [archive.name]
    assert b"PGDMP-synthetic" not in archive.read_bytes()
    decrypted = subprocess.run(
        ["gpg", "--batch", "--pinentry-mode", "loopback", "--passphrase-fd", "0", "--decrypt", str(archive)],
        input=b"synthetic passphrase", capture_output=True, check=True,
    ).stdout
    with tarfile.open(fileobj=io.BytesIO(decrypted)) as tar:
        assert tar.extractfile("faro-20261003-210000/faro.dump").read() == b"PGDMP-synthetic"


def test_prune_counts_encrypted_archives_with_folders(tmp_path: Path) -> None:
    (tmp_path / "faro-20261001-210000").mkdir()
    (tmp_path / "faro-20261002-210000.tar.gpg").write_bytes(b"x")
    (tmp_path / "faro-20261003-210000.tar.gpg").write_bytes(b"x")

    removed = prune(tmp_path, keep=1)

    assert [path.name for path in removed] == ["faro-20261001-210000", "faro-20261002-210000.tar.gpg"]


@pytest.mark.skipif(os.name != "nt", reason="needs Windows")
def test_windows_finds_the_tools_outside_the_path_and_refuses_a_linux_folder(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    calls = {}
    monkeypatch.setattr(backup_db, "load_dotenv", lambda: None)
    monkeypatch.setattr(backup_db, "resolve_dsn", lambda: "postgresql://u@localhost/x")
    monkeypatch.setattr(backup_db, "run_backup", lambda dsn, dest, **kw: calls.update(kw) or {"status": "ok"})
    monkeypatch.setattr(backup_db.shutil, "which", lambda name: None)
    pg_dump = tmp_path / "PostgreSQL" / "18" / "bin" / "pg_dump.exe"
    gpg = tmp_path / "Git" / "usr" / "bin" / "gpg.exe"
    for tool in (tmp_path / "PostgreSQL" / "9" / "bin" / "pg_dump.exe", pg_dump, gpg):
        tool.parent.mkdir(parents=True)
        tool.touch()
    monkeypatch.setenv("ProgramFiles", str(tmp_path))
    monkeypatch.delenv("PG_DUMP_PATH", raising=False)

    assert backup_db.main(["--dest", str(tmp_path / "out")]) == 0
    assert (calls["pg_dump"], calls["gpg"]) == (str(pg_dump), str(gpg))

    monkeypatch.setattr(Path, "mkdir", lambda self, **kw: None)
    assert backup_db.main(["--dest", r"\\nas\backups\faro"]) == 0

    with pytest.raises(SystemExit):
        backup_db.main(["--dest", "/mnt/c/Respaldos/Faro"])
    assert "Linux" in capsys.readouterr().err
