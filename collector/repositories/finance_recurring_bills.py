"""Personal-finance recurring-bills repository mixin.

Owns recurring bill definitions, stale pending-payment pruning, next
pending-occurrence generation, and occurrence settlement.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import psycopg
from psycopg import sql

from brain.finance.recurrence import (
    is_occurrence,
    occurrence_after,
    occurrence_on_or_after,
    occurrences_between,
)
from collector.repositories.base import (
    DEFAULT_SPACE_SLUG,
    SPACE_ID_SQL,
    LocalPostgresRecordNotFound,
    PendingOccurrenceConflict,
    _RepositoryBase,
)


class FinanceRecurringBillsMixin(_RepositoryBase):
    def get_finance_recurring_bills(
        self, *, include_inactive: bool = False, space: str = DEFAULT_SPACE_SLUG
    ) -> list[dict[str, Any]]:
        """Bills joined to their next PENDING occurrence via a ``LATERAL``
        join (equivalent to the ``min(due_date) ... where status = 'pending'``
        read described in 0008's comment on
        ``finance_recurring_bill_payments_pending_idx``, but also carries
        that occurrence's status alongside its date)."""
        where_clause = sql.SQL("WHERE b.space_id = {space}").format(space=SPACE_ID_SQL)
        if not include_inactive:
            where_clause = where_clause + sql.SQL(" AND b.is_active")
        query = sql.SQL(
            """
            SELECT
                b.*,
                next_payment.due_date AS next_due_date,
                next_payment.status AS next_status
            FROM finance_recurring_bills b
            LEFT JOIN LATERAL (
                SELECT due_date, status
                FROM finance_recurring_bill_payments
                WHERE bill_id = b.id AND status = 'pending'
                ORDER BY due_date ASC
                LIMIT 1
            ) next_payment ON true
            {where_clause}
            ORDER BY b.name ASC
            """
        ).format(where_clause=where_clause)
        with self._cursor() as cur:
            cur.execute(query, (space,))
            return cur.fetchall()

    def upsert_finance_recurring_bill(
        self, row: dict[str, Any], *, today: date, space: str = DEFAULT_SPACE_SLUG
    ) -> dict[str, Any]:
        """Save a bill (an edit when ``row`` carries an ``id``) and, for an
        ACTIVE bill, make sure it has its one pending occurrence -- both in a
        single transaction, so a bill never exists without its pending row.

        * The first pending occurrence is the earliest one on or after
          ``today``, so an old anchor never fabricates an overdue row.
        * On an edit, a pending row (no linked transaction) that the new
          schedule no longer justifies is deleted and regenerated (see
          ``_drop_stale_pending_payments``); a still-valid pending row --
          including an overdue one -- is kept. Paid and skipped rows are
          history and are never touched.
        * Idempotent: re-saving an unchanged bill changes nothing.

        The returned row carries ``next_due_date`` / ``next_status`` like a
        ``get_finance_recurring_bills`` row does. An inactive bill keeps
        whatever pending row it had, and reactivating it keeps that row (an old
        one shows as overdue until it is paid or skipped).

        The bill belongs to ``space``; editing an id of another space raises
        ``LocalPostgresRecordNotFound``."""
        with self._cursor() as cur:
            bill = self._upsert_by_id_on(
                cur, "finance_recurring_bills", row, space_id=self._finance_space_id(cur, space)
            )
            next_due_date = None
            if bill["is_active"]:
                self._drop_stale_pending_payments(cur, bill, today=today)
                next_due_date = self._ensure_pending_payment(cur, bill, not_before=today)
        return {**bill, "next_due_date": next_due_date, "next_status": "pending" if next_due_date else None}

    @staticmethod
    def _drop_stale_pending_payments(
        cur: psycopg.Cursor[dict[str, Any]], bill: dict[str, Any], *, today: date
    ) -> None:
        """Delete the bill's pending rows (without a linked transaction) that
        its CURRENT schedule no longer justifies. A pending row is stale when

        * its date is not one of the schedule's dates (the anchor or the
          frequency changed), or
        * it is dated ``today`` or later yet skips an earlier schedule date
          that has no settled row (e.g. an annual bill edited to monthly:
          the row sitting a year out would hide this month's payment).

        An overdue row that is still a schedule date is kept: it is a
        genuinely unpaid occurrence, not an artifact of the edit."""
        cur.execute(
            "SELECT id, due_date FROM finance_recurring_bill_payments "
            "WHERE bill_id = %s AND status = 'pending' AND transaction_id IS NULL",
            (bill["id"],),
        )
        pending = cur.fetchall()
        if not pending:
            return

        cur.execute(
            "SELECT due_date FROM finance_recurring_bill_payments WHERE bill_id = %s AND status <> 'pending'",
            (bill["id"],),
        )
        settled = {payment["due_date"] for payment in cur.fetchall()}
        anchor, frequency = bill["anchor_due_date"], bill["frequency"]

        def is_stale(due_date: date) -> bool:
            if not is_occurrence(anchor, frequency, due_date):
                return True
            if due_date < today:
                return False
            earlier = occurrences_between(anchor, frequency, today, due_date - timedelta(days=1))
            return any(occurrence not in settled for occurrence in earlier)

        stale_ids = [payment["id"] for payment in pending if is_stale(payment["due_date"])]
        if stale_ids:
            cur.execute("DELETE FROM finance_recurring_bill_payments WHERE id = ANY(%s::uuid[])", (stale_ids,))

    @staticmethod
    def _ensure_pending_payment(
        cur: psycopg.Cursor[dict[str, Any]], bill: dict[str, Any], *, not_before: date
    ) -> date:
        """Guarantee the bill has a pending occurrence and return its due date.

        The schema's design is ONE pending row per bill at a time (0008, now
        also enforced by 0013's partial unique index), so when one already
        exists (the earliest wins) nothing is created. This check is what
        keeps the rule correct on a database without that index.
        Otherwise the new row is the earliest schedule date on or after
        ``not_before`` that has no row yet -- skipping dates that already
        exist as paid/skipped history, so settling an old occurrence never
        collides with a later one that was settled first. Dates always come
        from the anchor (``brain.finance.recurrence``), never by chaining."""
        cur.execute(
            "SELECT min(due_date) AS due_date FROM finance_recurring_bill_payments "
            "WHERE bill_id = %s AND status = 'pending'",
            (bill["id"],),
        )
        existing_row = cur.fetchone()
        existing_pending = existing_row["due_date"] if existing_row is not None else None
        if existing_pending is not None:
            return existing_pending

        cur.execute(
            "SELECT due_date FROM finance_recurring_bill_payments WHERE bill_id = %s AND due_date >= %s",
            (bill["id"], not_before),
        )
        taken = {payment["due_date"] for payment in cur.fetchall()}
        anchor, frequency = bill["anchor_due_date"], bill["frequency"]
        due_date = occurrence_on_or_after(anchor, frequency, not_before)
        while due_date in taken:
            due_date = occurrence_after(anchor, frequency, due_date)
        cur.execute(
            "INSERT INTO finance_recurring_bill_payments (bill_id, due_date) VALUES (%s, %s) "
            "ON CONFLICT (bill_id, due_date) DO NOTHING",
            (bill["id"], due_date),
        )
        return due_date

    def upsert_finance_recurring_bill_payment(
        self, row: dict[str, Any], space: str = DEFAULT_SPACE_SLUG
    ) -> dict[str, Any] | None:
        """Upsert one occurrence by its natural key (``bill_id``,
        ``due_date``) -- the unique index this targets is
        ``finance_recurring_bill_payments_occurrence_key`` from 0008 -- and,
        when it is settled (``paid`` or ``skipped``) on an ACTIVE bill, create
        the bill's NEXT pending occurrence: the earliest schedule date
        strictly after the settled one, even if that date is already past (a
        genuinely unpaid occurrence stays visible as overdue). One
        transaction; the bill row is locked so concurrent saves/settlements of
        the same bill serialize.

        Idempotent: repeating the same call keeps the original ``paid_at`` and
        creates nothing new. ``None`` when the bill does not exist in ``space``. No ledger
        transaction is created; ``transaction_id`` is only an optional link.

        One pending occurrence per bill. A ``pending`` write on a due date
        other than the bill's current pending row (including reopening a paid
        or skipped date) raises ``PendingOccurrenceConflict`` before anything
        is written: the bill row is locked, so the check cannot race, and it
        holds whether or not migration 0013's partial unique index exists
        (the index is only a backstop for writers that bypass this method).
        Repeating the write on the pending row's own date stays a plain
        idempotent update."""
        with self._cursor() as cur:
            cur.execute(
                sql.SQL(
                    "SELECT * FROM finance_recurring_bills WHERE id = %s AND space_id = {space} FOR UPDATE"
                ).format(space=SPACE_ID_SQL),
                (row["bill_id"], space),
            )
            bill = cur.fetchone()
            if bill is None:
                return None
            if row.get("transaction_id"):
                cur.execute(
                    sql.SQL("SELECT 1 FROM finance_transactions WHERE id = %s AND space_id = {space}").format(
                        space=SPACE_ID_SQL
                    ),
                    (row["transaction_id"], space),
                )
                if cur.fetchone() is None:
                    # A payment may only link a transaction of its own space.
                    raise LocalPostgresRecordNotFound("finance_transactions", str(row["transaction_id"]))

            if row.get("status", "pending") == "pending":
                cur.execute(
                    "SELECT due_date FROM finance_recurring_bill_payments "
                    "WHERE bill_id = %s AND status = 'pending' ORDER BY due_date",
                    (row["bill_id"],),
                )
                pending_dates = [payment["due_date"] for payment in cur.fetchall()]
                if pending_dates and row["due_date"] not in pending_dates:
                    raise PendingOccurrenceConflict(
                        bill_id=str(row["bill_id"]),
                        existing_due_date=pending_dates[0],
                        requested_due_date=row["due_date"],
                    )

            cur.execute(
                "SELECT status FROM finance_recurring_bill_payments WHERE bill_id = %s AND due_date = %s",
                (row["bill_id"], row["due_date"]),
            )
            stored = cur.fetchone()
            if stored is not None and stored["status"] == "paid" and row.get("status") == "paid":
                row = {column: value for column, value in row.items() if column != "paid_at"}

            self._upsert_batch_on(cur, "finance_recurring_bill_payments", [row], ("bill_id", "due_date"))
            cur.execute(
                "SELECT * FROM finance_recurring_bill_payments WHERE bill_id = %s AND due_date = %s",
                (row["bill_id"], row["due_date"]),
            )
            payment = self._require_row(cur, "UPSERT finance_recurring_bill_payments")
            if payment["status"] in ("paid", "skipped") and bill["is_active"]:
                self._ensure_pending_payment(
                    cur, bill, not_before=payment["due_date"] + timedelta(days=1)
                )
            return payment
