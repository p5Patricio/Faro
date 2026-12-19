"""Wait until the local PostgreSQL accepts connections.

Usage::

    .venv/bin/python -m db.wait [--timeout 120]

Faro's systemd units are *user* units, and a user manager cannot order itself
after the *system* unit ``postgresql@18-main.service``, so ``After=`` never
waited for the cluster. Right after WSL boots, ``Persistent=true`` timers fire
while PostgreSQL is still starting ("the database system is starting up").
Every unit that touches the database runs this module as ``ExecStartPre``:
it retries with exponential backoff and exits 1 only when the timeout passes.
"""

from __future__ import annotations

import argparse
import logging
import time
from collections.abc import Callable
from typing import Any

import psycopg

from collector.local_repository import LocalPostgresConfig

logger = logging.getLogger("faro.db_wait")

DEFAULT_TIMEOUT_SECONDS = 120.0
_MAX_DELAY_SECONDS = 10.0


class DatabaseUnavailableError(RuntimeError):
    """PostgreSQL did not accept a connection before the timeout."""


def wait_for_db(
    dsn: str,
    *,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    connect: Callable[..., Any] = psycopg.connect,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> int:
    """Return the number of attempts it took to connect; raise
    ``DatabaseUnavailableError`` once ``timeout`` seconds have passed."""
    deadline = clock() + timeout
    delay = 1.0
    attempt = 0
    while True:
        attempt += 1
        try:
            connect(dsn, connect_timeout=5).close()
            return attempt
        except psycopg.OperationalError as error:
            remaining = deadline - clock()
            if remaining <= 0:
                raise DatabaseUnavailableError(
                    f"PostgreSQL not ready after {attempt} attempts: {error}"
                ) from error
            logger.info("PostgreSQL not ready (attempt %d): %s", attempt, error)
            sleep(min(delay, remaining))
            delay = min(delay * 2, _MAX_DELAY_SECONDS)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Wait until the local PostgreSQL accepts connections")
    parser.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT_SECONDS)
    args = parser.parse_args(argv)
    try:
        attempts = wait_for_db(LocalPostgresConfig.from_env().dsn, timeout=args.timeout)
    except (DatabaseUnavailableError, RuntimeError, psycopg.Error) as error:
        logger.error("%s", error)
        return 1
    logger.info("PostgreSQL ready after %d attempt(s)", attempts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
