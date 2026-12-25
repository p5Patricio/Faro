"""Small typed helpers over a psycopg connection."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import psycopg


def scalar(connection: psycopg.Connection, query: Any, params: Sequence[Any] | None = None) -> Any:
    """The first column of the first row; an error when the query returns none."""
    row = connection.execute(query, params).fetchone()
    if row is None:
        raise RuntimeError("The query returned no rows")
    return row[0]


def split_password(params: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    """Connection parameters without the password, and the environment that carries
    it in ``PGPASSWORD`` (so it never shows up in a process list)."""
    rest = dict(params)
    password = rest.pop("password", None)
    return rest, {"PGPASSWORD": str(password)} if password else {}
