"""B0.2: jobs wait for PostgreSQL instead of failing right after WSL boots."""

from __future__ import annotations

from pathlib import Path

import psycopg
import pytest

from db import wait
from db.wait import DatabaseUnavailableError, wait_for_db

UNITS = Path(__file__).resolve().parents[1] / "ops" / "linux" / "systemd"
DATABASE_UNITS = ["faro-api", "faro-backup", "faro-daily-cycle", "faro-finance-bot", "faro-fundamentals",
                  "faro-news", "faro-weekly-retrain"]


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0
        self.sleeps: list[float] = []

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def flaky_connect(failures: int):
    calls = {"count": 0}

    def connect(dsn: str, **kwargs):
        calls["count"] += 1
        if calls["count"] <= failures:
            raise psycopg.OperationalError("the database system is starting up")
        return type("Connection", (), {"close": lambda self: None})()

    return connect


def test_retries_with_backoff_until_the_database_answers() -> None:
    clock = FakeClock()

    attempts = wait_for_db("dsn", connect=flaky_connect(3), sleep=clock.sleep, clock=lambda: clock.now)

    assert attempts == 4
    assert clock.sleeps == [1.0, 2.0, 4.0]


def test_gives_up_after_the_timeout() -> None:
    clock = FakeClock()

    with pytest.raises(DatabaseUnavailableError, match="starting up"):
        wait_for_db("dsn", timeout=5, connect=flaky_connect(99), sleep=clock.sleep, clock=lambda: clock.now)
    assert sum(clock.sleeps) == 5


def test_cli_exits_1_when_the_database_never_answers(monkeypatch) -> None:
    def refuse(dsn, **kwargs):
        raise DatabaseUnavailableError("PostgreSQL not ready")

    monkeypatch.setattr(wait, "wait_for_db", refuse)

    assert wait.main(["--timeout", "0"]) == 1


@pytest.mark.parametrize("unit", DATABASE_UNITS)
def test_every_database_unit_waits_for_postgresql_before_starting(unit: str) -> None:
    text = (UNITS / f"{unit}.service").read_text(encoding="utf-8")

    assert "ExecStartPre=@REPO@/.venv/bin/python -m db.wait" in text
    assert "postgresql.service" not in text  # a user unit cannot order itself after a system unit
    if "Type=oneshot" not in text:  # a long-running service keeps the 90 s default start timeout
        assert "TimeoutStartSec=210" in text
