"""Shared database infrastructure for ``collector.repositories``.

Owns connection/pool configuration, repository exception classes, UUID and
numeric adapters, session timezone pinning, batched upsert/insert primitives,
schema introspection, and ``psycopg.sql`` composition / whitelist helpers.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date
from typing import Any

import pandas as pd
import psycopg
from dotenv import load_dotenv
from psycopg import pq, sql
from psycopg.adapt import Loader
from psycopg.rows import dict_row
from psycopg.types.numeric import FloatLoader
from psycopg_pool import ConnectionPool

# Keep the original logger name so existing callers and tests filtering on
# ``collector.local_repository`` continue to capture repository warnings.
logger = logging.getLogger("collector.local_repository")

# The ledger's calendar: "which month is this?" is answered in the user's
# local time, not in whatever zone the database server happens to use.
LEDGER_TIMEZONE = "America/Mexico_City"

# Name of the attribute where the "is_liquid column exists" answer is cached
# on the pool (production) or the injected connection (tests). See
# `FinancePlanningMixin.net_worth_liquidity_flags_available`.
_LIQUIDITY_PROBE_ATTR = "_faro_net_worth_is_liquid_present"

# Finance "spaces" (0020): the slug every finance read/write defaults to, and
# the subquery that turns a slug into its id. An unknown slug yields NULL, so a
# filter on it matches nothing.
DEFAULT_SPACE_SLUG = "personal"
SPACE_ID_SQL = sql.SQL("(SELECT id FROM finance_spaces WHERE slug = %s)")

_FINANCE_SPACES_PROBE_ATTR = "_faro_finance_spaces_present"

_VALID_ORDER_DIRECTIONS: frozenset[str] = frozenset({"ASC", "DESC"})


class _UUIDStrLoader(Loader):
    """Load ``uuid`` columns as ``str`` instead of psycopg3's default ``uuid.UUID``.

    Every id-returning repository method returns a plain string, matching
    this module's own public contract regardless of caller.
    """

    def load(self, data: bytes | bytearray | memoryview[int]) -> str:
        return bytes(data).decode()


@dataclass(frozen=True)
class LocalPostgresConfig:
    dsn: str

    @classmethod
    def from_env(cls) -> LocalPostgresConfig:
        load_dotenv()
        dsn = os.getenv("LOCAL_DATABASE_URL")
        if dsn:
            return cls(dsn=dsn)

        host = os.getenv("PGHOST")
        dbname = os.getenv("PGDATABASE")
        user = os.getenv("PGUSER")
        if host and dbname and user:
            port = os.getenv("PGPORT", "5432")
            password = os.getenv("PGPASSWORD")
            auth = f"{user}:{password}@" if password else f"{user}@"
            return cls(dsn=f"postgresql://{auth}{host}:{port}/{dbname}")

        raise RuntimeError(
            "LOCAL_DATABASE_URL or PGHOST/PGPORT/PGDATABASE/PGUSER must be set"
        )


class LocalPostgresError(RuntimeError):
    """Raised when a local Postgres operation fails.

    Subclasses ``RuntimeError`` so existing ``except RuntimeError`` call
    sites in ``api/main.py`` keep working unchanged.
    """


class LocalPostgresRecordNotFound(LocalPostgresError):
    """An edit named an ``id`` that has no row. Still a ``LocalPostgresError``
    (so generic ``except RuntimeError`` sites keep working), but distinct so a
    router can answer 404 instead of 503."""


class PendingOccurrenceConflict(Exception):
    """A recurring bill may have only ONE pending occurrence, and a write
    asked for a second one (a ``pending`` status on a due date other than the
    bill's current pending row).

    Deliberately NOT a ``RuntimeError``: it is a client mistake the router
    turns into a 422, not a database failure that ``except RuntimeError``
    call sites turn into a 503.
    """

    def __init__(self, *, bill_id: str, existing_due_date: date, requested_due_date: date) -> None:
        super().__init__(
            f"bill {bill_id} already has a pending occurrence on {existing_due_date.isoformat()}; "
            f"cannot leave {requested_due_date.isoformat()} pending too"
        )
        self.bill_id = bill_id
        self.existing_due_date = existing_due_date
        self.requested_due_date = requested_due_date


def validate_order_direction(direction: str) -> sql.SQL:
    """Validate an SQL ORDER BY direction against an explicit whitelist."""
    if direction not in _VALID_ORDER_DIRECTIONS:
        raise ValueError(f"Invalid SQL order direction: {direction!r}")
    return sql.SQL(direction)


def _order_sql(ascending: bool) -> sql.SQL:
    return validate_order_direction("ASC" if ascending else "DESC")


def _where_clause(conditions: list[sql.Composable]) -> sql.Composable:
    if not conditions:
        return sql.SQL("")
    return sql.SQL(" WHERE ") + sql.SQL(" AND ").join(conditions)


def _limit_clause(limit: int | None, params: list[Any]) -> sql.SQL:
    if limit is None:
        return sql.SQL("")
    params.append(limit)
    return sql.SQL(" LIMIT %s")


def _json_value(value: Any) -> Any:
    if pd.isna(value):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


def _timestamp_or_none(value: Any) -> str | None:
    if value is None or pd.isna(value):
        return None
    return pd.Timestamp(value).isoformat()


def _json_safe(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    if isinstance(value, tuple):
        return [_json_safe(item) for item in value]
    return _json_value(value)


@dataclass
class _RepositoryBase:
    """Shared psycopg3 connection handling and low-level SQL primitives.

    Accepts either a ``pool`` (production/collector/brain usage) or an
    injected ``connection`` (test usage: the caller manages
    ``BEGIN``/``ROLLBACK`` around the connection for isolation).
    """

    pool: ConnectionPool | None = None
    connection: psycopg.Connection | None = None

    def __post_init__(self) -> None:
        if self.pool is None and self.connection is None:
            raise LocalPostgresError("LocalPostgresRepository requires a pool or connection")

    @staticmethod
    def _configure(conn: psycopg.Connection) -> None:
        # D5: without this, `numeric` columns decode to Decimal and pandas
        # DataFrames silently degrade to object dtype, breaking arithmetic
        # in brain/. Also normalizes `uuid` columns back to str (see
        # _UUIDStrLoader) to match PostgREST's JSON contract.
        conn.adapters.register_loader("numeric", FloatLoader)
        conn.adapters.register_loader("uuid", _UUIDStrLoader)
        _RepositoryBase._pin_session_timezone(conn)

    @staticmethod
    def _pin_session_timezone(conn: psycopg.Connection) -> None:
        """Pin the session to ``LEDGER_TIMEZONE`` so month boundaries (a
        ``timestamptz`` compared with a ``date``) never depend on the server's
        configured zone. A no-op once pinned. ``set_config`` (not ``SET``) so
        the value can be a bound parameter. On a connection that is idle and
        not autocommit (a fresh pool connection) the setting is committed so
        the pool does not discard it; a connection already inside a caller's
        transaction is left alone, never committed on the caller's behalf."""
        if conn.info.parameter_status("TimeZone") == LEDGER_TIMEZONE:
            return
        was_idle = conn.info.transaction_status == pq.TransactionStatus.IDLE
        conn.execute("SELECT set_config('TimeZone', %s, false)", (LEDGER_TIMEZONE,))
        if was_idle and not conn.autocommit:
            conn.commit()

    @contextmanager
    def _cursor(self) -> Iterator[psycopg.Cursor[dict[str, Any]]]:
        try:
            if self.connection is not None:
                self._configure(self.connection)
                with self.connection.cursor(row_factory=dict_row) as cur:
                    yield cur
            else:
                assert self.pool is not None
                with self.pool.connection() as conn:
                    self._configure(conn)
                    with conn.cursor(row_factory=dict_row) as cur:
                        yield cur
        except psycopg.Error as exc:
            raise LocalPostgresError(str(exc)) from exc

    def _upsert_batch(
        self,
        table: str,
        rows: list[dict[str, Any]],
        conflict_cols: tuple[str, ...],
    ) -> int:
        """INSERT ... ON CONFLICT DO UPDATE, equivalent to PostgREST's
        ``?on_conflict=a,b`` + ``Prefer: resolution=merge-duplicates``, which
        updates every column present in the payload."""
        if not rows:
            return 0
        with self._cursor() as cur:
            return self._upsert_batch_on(cur, table, rows, conflict_cols)

    @staticmethod
    def _upsert_batch_on(
        cur: psycopg.Cursor[dict[str, Any]],
        table: str,
        rows: list[dict[str, Any]],
        conflict_cols: tuple[str, ...],
    ) -> int:
        """``_upsert_batch`` on a cursor the caller already holds, so a caller
        that needs several statements in ONE transaction (a pooled ``_cursor()``
        block is one transaction; two of them are two) can compose it."""
        columns = list(rows[0].keys())
        update_cols = [column for column in columns if column not in conflict_cols]

        insert_cols_sql = sql.SQL(", ").join(sql.Identifier(column) for column in columns)
        placeholders_sql = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
        conflict_sql = sql.SQL(", ").join(sql.Identifier(column) for column in conflict_cols)

        if update_cols:
            updates_sql = sql.SQL(", ").join(
                sql.SQL("{column} = EXCLUDED.{column}").format(column=sql.Identifier(column))
                for column in update_cols
            )
            query = sql.SQL(
                "INSERT INTO {table} ({cols}) VALUES ({placeholders}) "
                "ON CONFLICT ({conflict}) DO UPDATE SET {updates}"
            ).format(
                table=sql.Identifier(table),
                cols=insert_cols_sql,
                placeholders=placeholders_sql,
                conflict=conflict_sql,
                updates=updates_sql,
            )
        else:
            query = sql.SQL(
                "INSERT INTO {table} ({cols}) VALUES ({placeholders}) "
                "ON CONFLICT ({conflict}) DO NOTHING"
            ).format(
                table=sql.Identifier(table),
                cols=insert_cols_sql,
                placeholders=placeholders_sql,
                conflict=conflict_sql,
            )

        params = [tuple(row[column] for column in columns) for row in rows]
        cur.executemany(query, params)
        # Preserves today's return semantics: the submitted row count, not
        # the affected-row count.
        return len(rows)

    def _insert_batch(self, table: str, rows: list[dict[str, Any]]) -> int:
        """Plain batched INSERT with no conflict handling (today's behavior
        for backtest trades and paper trading events)."""
        if not rows:
            return 0

        columns = list(rows[0].keys())
        query = sql.SQL("INSERT INTO {table} ({cols}) VALUES ({placeholders})").format(
            table=sql.Identifier(table),
            cols=sql.SQL(", ").join(sql.Identifier(column) for column in columns),
            placeholders=sql.SQL(", ").join(sql.Placeholder() for _ in columns),
        )
        params = [tuple(row[column] for column in columns) for row in rows]
        with self._cursor() as cur:
            cur.executemany(query, params)
        return len(rows)

    def _upsert_by_id(self, table: str, row: dict[str, Any]) -> dict[str, Any]:
        """Update-by-id when the caller supplies one (an edit), else INSERT a
        fresh row. This is the shape for tables with no natural business key
        besides the surrogate ``id`` (recurring bills, goals) -- unlike
        ``client_id`` for transactions or the partial-unique-index pair for
        budgets, there's nothing else to conflict on. Every column present in
        ``row`` is overwritten on update, matching a UI that always submits
        the whole record."""
        with self._cursor() as cur:
            return self._upsert_by_id_on(cur, table, row)

    @staticmethod
    def _require_row(cur: psycopg.Cursor[dict[str, Any]], context: str) -> dict[str, Any]:
        """Fetch one row from ``cur`` or raise ``LocalPostgresError`` when absent."""
        row = cur.fetchone()
        if row is None:
            raise LocalPostgresError(f"{context} returned no row")
        return row

    @staticmethod
    def _finance_space_id(cur: psycopg.Cursor[dict[str, Any]], slug: str) -> str:
        """The id of the finance space ``slug``; ``LocalPostgresRecordNotFound``
        when no such space exists (callers that write must not guess one)."""
        cur.execute("SELECT id FROM finance_spaces WHERE slug = %s", (slug,))
        row = cur.fetchone()
        if row is None:
            raise LocalPostgresRecordNotFound(f"finance space not found: {slug}")
        return row["id"]

    @staticmethod
    def _upsert_by_id_on(
        cur: psycopg.Cursor[dict[str, Any]],
        table: str,
        row: dict[str, Any],
        *,
        space_id: str | None = None,
    ) -> dict[str, Any]:
        """``_upsert_by_id`` on a cursor the caller already holds (see
        ``_upsert_batch_on`` for why). With ``space_id`` the row is scoped to
        that finance space: an insert stores it, and an update only matches a
        row of that space (an id from another space is "not found")."""
        payload = dict(row)
        record_id = payload.pop("id", None)
        payload.pop("space_id", None)
        columns = list(payload.keys())

        if record_id:
            updates_sql = sql.SQL(", ").join(
                sql.SQL("{column} = {placeholder}").format(
                    column=sql.Identifier(column), placeholder=sql.Placeholder()
                )
                for column in columns
            )
            scope_sql = sql.SQL(" AND space_id = %s") if space_id is not None else sql.SQL("")
            query = sql.SQL(
                "UPDATE {table} SET {updates}, updated_at = now() WHERE id = {placeholder}{scope} RETURNING *"
            ).format(
                table=sql.Identifier(table), updates=updates_sql, placeholder=sql.Placeholder(), scope=scope_sql
            )
            cur.execute(query, (*payload.values(), record_id, *((space_id,) if space_id is not None else ())))
            updated = cur.fetchone()
            if updated is None:
                raise LocalPostgresRecordNotFound(f"{table} row not found: {record_id}")
            return updated

        if space_id is not None:
            payload["space_id"] = space_id
            columns = list(payload.keys())
        insert_cols_sql = sql.SQL(", ").join(sql.Identifier(column) for column in columns)
        placeholders_sql = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
        query = sql.SQL(
            "INSERT INTO {table} ({cols}) VALUES ({placeholders}) RETURNING *"
        ).format(table=sql.Identifier(table), cols=insert_cols_sql, placeholders=placeholders_sql)
        cur.execute(query, tuple(payload.values()))
        return _RepositoryBase._require_row(cur, f"INSERT INTO {table}")

    def relation_exists(self, name: str) -> bool:
        with self._cursor() as cur:
            cur.execute("SELECT to_regclass(%s) IS NOT NULL AS relation_exists", (name,))
            row = cur.fetchone()
        return bool(row["relation_exists"]) if row is not None else False
