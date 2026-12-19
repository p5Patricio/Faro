"""Personal-finance ledger repository mixin.

Owns categories, accounts, Telegram sync cursor/batches, and ledger
transaction reads and upserts.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from psycopg import sql
from psycopg.types.json import Jsonb

from collector.repositories.base import _json_safe, _RepositoryBase, _timestamp_or_none, _where_clause


class FinanceLedgerMixin(_RepositoryBase):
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

    def get_finance_accounts(self) -> list[dict[str, Any]]:
        """Active accounts, for ``ops/finance_bot.py``'s account-word matcher
        and default-account fallback."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, name, account_type, currency FROM finance_accounts "
                "WHERE is_active ORDER BY name ASC"
            )
            return cur.fetchall()

    def get_finance_account(self, account_id: str) -> dict[str, Any] | None:
        """One account by id, ACTIVE OR NOT: an edit of an old transaction
        must still resolve the account it was booked to, even if that account
        has since been retired. ``None`` when the id does not exist."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, name, account_type, currency, is_active FROM finance_accounts WHERE id = %s",
                (account_id,),
            )
            return cur.fetchone()

    def get_finance_sync_cursor(self, source: str) -> int | None:
        """The current high-water mark for ``source`` -- ``max`` over
        non-failed batches only, so a crashed pull never advances it (the
        partial index this mirrors is defined in 0008)."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT max(cursor_update_id) AS cursor_update_id FROM finance_sync_batches "
                "WHERE source = %s AND status <> 'failed'",
                (source,),
            )
            row = cur.fetchone()
        return row["cursor_update_id"] if row else None

    def upsert_finance_transactions(self, rows: list[dict[str, Any]]) -> int:
        """Thin wrapper over ``_upsert_batch``: ``client_id`` is the
        idempotency key (deterministically derived by the caller from the
        Telegram ``update_id``), so replaying a batch upserts instead of
        duplicating."""
        return self._upsert_batch("finance_transactions", rows, conflict_cols=("client_id",))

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
    ) -> None:
        """One audit row per poll -- the audit log IS the cursor (see 0008's
        comment on ``finance_sync_batches``)."""
        with self._cursor() as cur:
            cur.execute(
                """
                INSERT INTO finance_sync_batches
                    (source, cursor_update_id, received_count, applied_count, rejected_count,
                     status, error_reason, details, started_at, finished_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
                ),
            )

    def get_finance_transactions(
        self,
        *,
        month: str | None = None,
        category_id: str | None = None,
        account_id: str | None = None,
        limit: int = 200,
    ) -> list[dict[str, Any]]:
        """The ledger feed for the dashboard's transaction list. Always
        excludes tombstoned rows -- a soft-deleted transaction (``deleted_at``
        set) is gone from every normal read, mirroring 0008's partial
        indexes. ``month`` is ``"YYYY-MM"``; the half-open range
        (``>= month-01`` and ``< next month-01``) is what lets Postgres use
        ``finance_transactions_occurred_idx`` instead of a function index on
        ``date_trunc``."""
        conditions: list[sql.Composable] = [sql.SQL("deleted_at IS NULL")]
        params: list[Any] = []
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

    def get_finance_transaction_by_client_id(self, client_id: str) -> dict[str, Any] | None:
        """The stored row for an idempotency key, tombstoned or not -- the
        PUT handler compares it with an incoming edit to decide whether the
        materialized base amount has to be recomputed."""
        with self._cursor() as cur:
            cur.execute("SELECT * FROM finance_transactions WHERE client_id = %s", (client_id,))
            return cur.fetchone()

    def upsert_finance_transaction(self, row: dict[str, Any]) -> dict[str, Any]:
        """Single-row wrapper over ``upsert_finance_transactions``'s batch
        upsert, for the dashboard's one-row-at-a-time PUT. Re-reads the row
        afterward because ``_upsert_batch`` returns only a count, matching
        this file's read-after-write convention elsewhere (e.g.
        ``upsert_risk_profile``'s ``RETURNING *``)."""
        self.upsert_finance_transactions([row])
        with self._cursor() as cur:
            cur.execute(
                "SELECT * FROM finance_transactions WHERE client_id = %s",
                (row["client_id"],),
            )
            return self._require_row(cur, "UPSERT finance_transactions")
