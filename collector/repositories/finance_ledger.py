"""Personal-finance ledger repository mixin.

Owns categories, accounts, Telegram sync cursor/batches, and ledger
transaction reads and upserts.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from psycopg import sql
from psycopg.types.json import Jsonb

from collector.repositories.base import (
    _FINANCE_SPACES_PROBE_ATTR,
    DEFAULT_SPACE_SLUG,
    SPACE_ID_SQL,
    _json_safe,
    _RepositoryBase,
    _timestamp_or_none,
    _where_clause,
)


class FinanceLedgerMixin(_RepositoryBase):
    def finance_spaces_available(self) -> bool:
        """Whether migration 0020 is applied to THIS database. A positive
        answer is cached for the life of the pool (or injected connection); a
        negative one is not, so applying the migration takes effect on the next
        request without a restart (same pattern as
        ``net_worth_liquidity_flags_available``)."""
        target = self.connection if self.connection is not None else self.pool
        if getattr(target, _FINANCE_SPACES_PROBE_ATTR, False) is True:
            return True
        present = self.relation_exists("finance_spaces")
        if present:
            try:
                setattr(target, _FINANCE_SPACES_PROBE_ATTR, True)
            except AttributeError:
                pass
        return present

    def get_finance_spaces(self) -> list[dict[str, Any]]:
        """Every space, the user's own first."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT slug, name FROM finance_spaces ORDER BY (slug = %s) DESC, name ASC",
                (DEFAULT_SPACE_SLUG,),
            )
            return cur.fetchall()

    def get_finance_space(self, slug: str) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute("SELECT slug, name FROM finance_spaces WHERE slug = %s", (slug,))
            return cur.fetchone()

    def get_finance_categories(self) -> list[dict[str, Any]]:
        """Active categories, for ``ops/finance_bot.py``'s free-text matcher
        AND ``api/routers/finance.py``'s ``GET /categories`` (which also
        needs ``emoji`` for display -- the bot never used it, easy to miss).
        list[dict], matching the convention already used for other small
        reference/lookup tables (``get_assets``, ``get_active_notification_rules``)
        rather than the DataFrame shape used for time-series reads."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, slug, name, kind, budget_bucket, emoji FROM finance_categories "
                "WHERE is_active ORDER BY slug ASC"
            )
            return cur.fetchall()

    def get_finance_accounts(self, space: str = DEFAULT_SPACE_SLUG) -> list[dict[str, Any]]:
        """Active accounts of ``space``, for ``ops/finance_bot.py``'s
        account-word matcher and default-account fallback."""
        query = sql.SQL(
            "SELECT id, name, account_type, currency FROM finance_accounts "
            "WHERE is_active AND space_id = {space} ORDER BY name ASC"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (space,))
            return cur.fetchall()

    def get_finance_account(self, account_id: str, space: str = DEFAULT_SPACE_SLUG) -> dict[str, Any] | None:
        """One account of ``space`` by id, ACTIVE OR NOT: an edit of an old
        transaction must still resolve the account it was booked to, even if
        that account has since been retired. ``None`` when the id does not
        exist or belongs to another space."""
        query = sql.SQL(
            "SELECT id, name, account_type, currency, is_active FROM finance_accounts "
            "WHERE id = %s AND space_id = {space}"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (account_id, space))
            return cur.fetchone()

    def create_finance_account(
        self,
        name: str,
        account_type: str,
        currency: str,
        opening_balance_cents: int = 0,
        space: str = DEFAULT_SPACE_SLUG,
    ) -> dict[str, Any]:
        """The ACTIVE account called ``name`` in ``space`` (case-insensitive),
        created when missing: calling it twice never duplicates an account, and
        the same name in another space is a different account."""
        columns = "id, name, account_type, currency, is_active"
        with self._cursor() as cur:
            space_id = self._finance_space_id(cur, space)
            cur.execute(
                f"SELECT {columns} FROM finance_accounts "  # noqa: S608 -- constant column list
                "WHERE space_id = %s AND lower(name) = lower(%s) AND is_active",
                (space_id, name),
            )
            existing = cur.fetchone()
            if existing is not None:
                return existing
            cur.execute(
                "INSERT INTO finance_accounts (name, account_type, currency, opening_balance_cents, space_id) "
                f"VALUES (%s, %s, %s, %s, %s) RETURNING {columns}",  # noqa: S608
                (name, account_type, currency, opening_balance_cents, space_id),
            )
            return self._require_row(cur, "INSERT finance_accounts")

    def get_finance_sync_cursor(self, source: str, space: str = DEFAULT_SPACE_SLUG) -> int | None:
        """The current high-water mark for ``source`` -- ``max`` over
        non-failed batches only, so a crashed pull never advances it (the
        partial index this mirrors is defined in 0008)."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT max(cursor_update_id) AS cursor_update_id FROM finance_sync_batches "
                "WHERE source = %s AND status <> 'failed' "
                "AND space_id = (SELECT id FROM finance_spaces WHERE slug = %s)",
                (source, space),
            )
            row = cur.fetchone()
        return row["cursor_update_id"] if row else None

    def upsert_finance_transactions(self, rows: list[dict[str, Any]], space: str = DEFAULT_SPACE_SLUG) -> int:
        """Batch upsert into ``space``: (``space_id``, ``client_id``) is the
        idempotency key (``client_id`` deterministically derived by the caller
        from the Telegram ``update_id``), so replaying a batch upserts instead
        of duplicating, and the same key in another space is a different row."""
        if not rows:
            return 0
        with self._cursor() as cur:
            space_id = self._finance_space_id(cur, space)
            scoped = [{**row, "space_id": space_id} for row in rows]
            return self._upsert_batch_on(cur, "finance_transactions", scoped, ("space_id", "client_id"))

    def insert_finance_sync_batch(
        self,
        *,
        source: str,
        cursor_update_id: int | None,
        received_count: int,
        applied_count: int,
        rejected_count: int,
        status: str,
        error_reason: str | None = None,
        details: dict[str, Any] | None = None,
        started_at: str | datetime,
        finished_at: str | datetime | None = None,
        space: str = DEFAULT_SPACE_SLUG,
    ) -> None:
        """One audit row per poll -- the audit log IS the cursor (see 0008's
        comment on ``finance_sync_batches``)."""
        with self._cursor() as cur:
            space_id = self._finance_space_id(cur, space)
            cur.execute(
                """
                INSERT INTO finance_sync_batches
                    (source, cursor_update_id, received_count, applied_count, rejected_count,
                     status, error_reason, details, started_at, finished_at, space_id)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    source,
                    cursor_update_id,
                    received_count,
                    applied_count,
                    rejected_count,
                    status,
                    error_reason,
                    Jsonb(_json_safe(details or {})),
                    _timestamp_or_none(started_at),
                    _timestamp_or_none(finished_at),
                    space_id,
                ),
            )

    def get_finance_transactions(
        self,
        *,
        month: str | None = None,
        category_id: str | None = None,
        account_id: str | None = None,
        limit: int = 200,
        space: str = DEFAULT_SPACE_SLUG,
    ) -> list[dict[str, Any]]:
        """The ledger feed for the dashboard's transaction list. Always
        excludes tombstoned rows -- a soft-deleted transaction (``deleted_at``
        set) is gone from every normal read, mirroring 0008's partial
        indexes. ``month`` is ``"YYYY-MM"``; the half-open range
        (``>= month-01`` and ``< next month-01``) is what lets Postgres use
        ``finance_transactions_occurred_idx`` instead of a function index on
        ``date_trunc``."""
        conditions: list[sql.Composable] = [
            sql.SQL("deleted_at IS NULL"),
            sql.SQL("space_id = {space}").format(space=SPACE_ID_SQL),
        ]
        params: list[Any] = [space]
        if month:
            month_start = f"{month}-01"
            conditions.append(
                sql.SQL("occurred_at >= %s::date AND occurred_at < (%s::date + interval '1 month')")
            )
            params.extend([month_start, month_start])
        if category_id:
            conditions.append(sql.SQL("category_id = %s"))
            params.append(category_id)
        if account_id:
            conditions.append(sql.SQL("account_id = %s"))
            params.append(account_id)
        query = sql.SQL(
            "SELECT * FROM finance_transactions{where} ORDER BY occurred_at DESC LIMIT %s"
        ).format(where=_where_clause(conditions))
        params.append(limit)
        with self._cursor() as cur:
            cur.execute(query, params)
            return cur.fetchall()

    def get_finance_transaction_by_client_id(
        self, client_id: str, space: str = DEFAULT_SPACE_SLUG
    ) -> dict[str, Any] | None:
        """The stored row for an idempotency key, tombstoned or not -- the
        PUT handler compares it with an incoming edit to decide whether the
        materialized base amount has to be recomputed."""
        query = sql.SQL(
            "SELECT * FROM finance_transactions WHERE client_id = %s AND space_id = {space}"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (client_id, space))
            return cur.fetchone()

    def upsert_finance_transaction(self, row: dict[str, Any], space: str = DEFAULT_SPACE_SLUG) -> dict[str, Any]:
        """Single-row wrapper over ``upsert_finance_transactions``'s batch
        upsert, for the dashboard's one-row-at-a-time PUT. Re-reads the row
        afterward because ``_upsert_batch`` returns only a count, matching
        this file's read-after-write convention elsewhere (e.g.
        ``upsert_risk_profile``'s ``RETURNING *``)."""
        self.upsert_finance_transactions([row], space)
        query = sql.SQL(
            "SELECT * FROM finance_transactions WHERE client_id = %s AND space_id = {space}"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (row["client_id"], space))
            return self._require_row(cur, "UPSERT finance_transactions")
