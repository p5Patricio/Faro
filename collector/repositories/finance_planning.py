"""Personal-finance planning repository mixin.

Owns budgets, net-worth snapshots and liquidity flags, and financial goals.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from psycopg import sql

from brain.finance.currency import BASE_CURRENCY, base_amount_cents
from brain.finance.liquidity import default_is_liquid
from collector.repositories.base import (
    _LIQUIDITY_PROBE_ATTR,
    DEFAULT_SPACE_SLUG,
    SPACE_ID_SQL,
    _RepositoryBase,
    logger,
)


class FinancePlanningMixin(_RepositoryBase):
    @staticmethod
    def _base_amount_sql(alias: str = "") -> sql.Composed:
        """SQL twin of ``brain.finance.currency.base_amount_cents``: the
        materialized base amount, else the raw amount when the row is already
        in the base currency, else NULL (which ``SUM`` skips). Rows written
        before base amounts were materialized have a NULL
        ``amount_base_cents``, so a bare ``SUM(amount_cents)`` -- or a bare
        ``SUM(amount_base_cents)`` -- would be wrong for them. ``BASE_CURRENCY``
        is a module constant, never user input."""

        def col(name: str) -> sql.Identifier:
            return sql.Identifier(alias, name) if alias else sql.Identifier(name)

        # upper(trim()): `currency` is char(3), and a legacy value can be
        # lower-case or space-padded; Python's normalize_currency does the same.
        return sql.SQL(
            "COALESCE({amount_base}, "
            "CASE WHEN upper(trim({currency})) = {base_currency} THEN {amount} END)"
        ).format(
            amount_base=col("amount_base_cents"),
            currency=col("currency"),
            base_currency=sql.Literal(BASE_CURRENCY),
            amount=col("amount_cents"),
        )

    def get_finance_budgets(
        self, *, month: str | None = None, space: str = DEFAULT_SPACE_SLUG
    ) -> list[dict[str, Any]]:
        """Effective budget per category for a calendar month, joined to its
        live actual spend. ``effective_budgets`` picks the dated row
        (``period_month`` = that month) over the standing row
        (``period_month IS NULL``) via ``DISTINCT ON``'s tie-break --
        mirroring the two partial unique indexes 0008 defines for exactly
        this dated-overrides-standing relationship. ``actual_cents`` is
        summed at read time, never cached, same principle as net worth
        totals below.

        ``month`` defaults to the current calendar month: "how am I doing on
        budget" is meaningless for an unspecified month.

        ``actual_cents`` sums BASE amounts (budgets are base-currency-only in
        v1), so a foreign-currency expense counts at its converted value and
        one with no usable base amount is skipped rather than added raw.

        Only the budgets and expenses of ``space`` count.
        """
        month = month or date.today().strftime("%Y-%m")
        month_start = f"{month}-01"

        query = sql.SQL(
            """
            WITH effective_budgets AS (
                SELECT DISTINCT ON (category_id) *
                FROM finance_budgets
                WHERE (period_month = %s::date OR period_month IS NULL)
                  AND space_id = {space}
                ORDER BY category_id, (period_month IS NOT NULL) DESC
            ),
            month_spend AS (
                SELECT category_id, SUM({base_amount})::bigint AS actual_cents
                FROM finance_transactions
                WHERE kind = 'expense'
                  AND deleted_at IS NULL
                  AND space_id = {space}
                  AND occurred_at >= %s::date
                  AND occurred_at < (%s::date + interval '1 month')
                GROUP BY category_id
            )
            SELECT
                eb.category_id,
                c.name AS category_name,
                c.budget_bucket AS budget_bucket,
                eb.limit_cents,
                eb.percent_of_income,
                COALESCE(ms.actual_cents, 0) AS actual_cents
            FROM effective_budgets eb
            JOIN finance_categories c ON c.id = eb.category_id
            LEFT JOIN month_spend ms ON ms.category_id = eb.category_id
            ORDER BY c.name ASC
            """
        ).format(base_amount=self._base_amount_sql(), space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (month_start, space, space, month_start, month_start))
            return cur.fetchall()

    def upsert_finance_budget(self, row: dict[str, Any], space: str = DEFAULT_SPACE_SLUG) -> dict[str, Any]:
        """Upsert a budget row, targeting whichever partial unique index
        (0008's dated-row-vs-standing-row split) matches ``period_month``.
        ``_upsert_batch``'s single ``ON CONFLICT`` target can't express a
        partial index, so this is hand-written, same reason
        ``upsert_risk_profile`` above is hand-written. Both indexes are per
        space (0020), so the same category and month can have a budget in each."""
        payload = {**row, "space_id": None}
        period_month = payload.get("period_month")
        columns = list(payload.keys())
        update_cols = [column for column in columns if column not in ("category_id", "period_month", "space_id")]

        insert_cols_sql = sql.SQL(", ").join(sql.Identifier(column) for column in columns)
        placeholders_sql = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
        updates_sql = sql.SQL(", ").join(
            sql.SQL("{column} = EXCLUDED.{column}").format(column=sql.Identifier(column))
            for column in update_cols
        )
        conflict_target = (
            sql.SQL("(space_id, category_id) WHERE period_month IS NULL")
            if period_month is None
            else sql.SQL("(space_id, category_id, period_month) WHERE period_month IS NOT NULL")
        )
        query = sql.SQL(
            "INSERT INTO finance_budgets ({cols}) VALUES ({placeholders}) "
            "ON CONFLICT {conflict} DO UPDATE SET {updates}, updated_at = now() "
            "RETURNING *"
        ).format(
            cols=insert_cols_sql,
            placeholders=placeholders_sql,
            conflict=conflict_target,
            updates=updates_sql,
        )
        with self._cursor() as cur:
            payload["space_id"] = self._finance_space_id(cur, space)
            cur.execute(query, tuple(payload[column] for column in columns))
            return self._require_row(cur, "UPSERT finance_budgets")

    def get_finance_net_worth_snapshots(
        self, *, limit: int = 24, space: str = DEFAULT_SPACE_SLUG
    ) -> list[dict[str, Any]]:
        """Snapshots with totals computed at read time via a filtered
        aggregate over ``finance_net_worth_items`` -- 0008 deliberately does
        not store totals on the snapshot row (see its comment), so this is
        the one place that formula lives.

        Totals are in the BASE currency: each item contributes its base
        amount (see ``_base_amount_sql``), never its raw native amount."""
        query = sql.SQL(
            """
            SELECT
                s.id,
                s.snapshot_date,
                s.notes,
                s.created_at,
                COALESCE(SUM({base_amount}) FILTER (WHERE i.is_asset), 0)::bigint AS total_assets_cents,
                COALESCE(SUM({base_amount}) FILTER (WHERE NOT i.is_asset), 0)::bigint AS total_liabilities_cents,
                (COALESCE(SUM({base_amount}) FILTER (WHERE i.is_asset), 0)
                    - COALESCE(SUM({base_amount}) FILTER (WHERE NOT i.is_asset), 0))::bigint AS net_worth_cents
            FROM finance_net_worth_snapshots s
            LEFT JOIN finance_net_worth_items i ON i.snapshot_id = s.id
            WHERE s.space_id = {space}
            GROUP BY s.id
            ORDER BY s.snapshot_date DESC
            LIMIT %s
            """
        ).format(base_amount=self._base_amount_sql("i"), space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (space, limit))
            snapshots = cur.fetchall()
        if not snapshots:
            return []

        snapshot_ids = [row["id"] for row in snapshots]
        with self._cursor() as cur:
            cur.execute(
                "SELECT * FROM finance_net_worth_items WHERE snapshot_id = ANY(%s) "
                "ORDER BY snapshot_id, is_asset DESC, label ASC",
                (snapshot_ids,),
            )
            items = cur.fetchall()

        items_by_snapshot: dict[str, list[dict[str, Any]]] = {}
        for item in items:
            # A database without migration 0013 has no `is_liquid` column, and
            # `SELECT *` then simply omits it: the key is always present in
            # the API contract, null meaning "not classified".
            item.setdefault("is_liquid", None)
            items_by_snapshot.setdefault(item["snapshot_id"], []).append(item)
        for row in snapshots:
            row["items"] = items_by_snapshot.get(row["id"], [])
        return snapshots

    def net_worth_liquidity_flags_available(self) -> bool:
        """Whether ``finance_net_worth_items.is_liquid`` exists, i.e. whether
        migration 0013 is applied to THIS database. Code that reads or writes
        the flag checks this first and degrades to the legacy behavior when it
        is False (the scheduled jobs and the always-on API run this working
        tree before the user applies the migration).

        A positive answer is cached for the life of the pool (or the injected
        connection): a column does not disappear. A negative answer is NOT
        cached, so applying the migration takes effect on the next request
        without restarting anything; the probe is one catalog lookup."""
        target = self.connection if self.connection is not None else self.pool
        if getattr(target, _LIQUIDITY_PROBE_ATTR, False) is True:
            return True

        with self._cursor() as cur:
            cur.execute(
                """
                SELECT EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = current_schema()
                      AND table_name = 'finance_net_worth_items'
                      AND column_name = 'is_liquid'
                ) AS present
                """
            )
            present_row = cur.fetchone()
            present = bool(present_row["present"]) if present_row is not None else False

        if present:
            try:
                setattr(target, _LIQUIDITY_PROBE_ATTR, True)
            except AttributeError:  # an object that refuses attributes: just probe again next time
                pass
        return present

    @staticmethod
    def _resolve_liquidity_flag(
        item: dict[str, Any], stored_flags: dict[tuple[bool, str], bool]
    ) -> bool | None:
        """The ``is_liquid`` value to store for one item of a snapshot write.

        * A liability is never classified: ``None``.
        * A flag the client sent (``True``, ``False`` or an explicit ``None``
          for "not classified") is stored as given.
        * A flag the client did not send keeps the classification the same
          item (same kind and label) already had in this snapshot -- a repeat
          write of the worksheet must not silently flip a choice -- and only a
          genuinely new item, or one still unclassified, gets the default for
          its ``item_type`` (``brain.finance.liquidity.default_is_liquid``).
        """
        if not item["is_asset"]:
            return None
        if "is_liquid" in item:
            return item["is_liquid"]
        stored = stored_flags.get((True, item["label"].strip().lower()))
        if stored is not None:
            return stored
        return default_is_liquid(item.get("item_type", "other"), is_asset=True)

    def upsert_finance_net_worth_snapshot(
        self,
        *,
        snapshot_date: str | date,
        notes: str | None,
        items: list[dict[str, Any]],
        space: str = DEFAULT_SPACE_SLUG,
    ) -> dict[str, Any]:
        """Upsert one snapshot and REPLACE its item list wholesale, all
        inside one transaction: a single ``_cursor()`` call spans every
        statement here, and the pool commits or rolls back that whole block
        as a unit (see ``_cursor()``'s docstring). Replacing rather than
        diffing items is deliberately simple -- the dashboard always submits
        the full worksheet, matching the book's paper-form workflow, not a
        line-item editor.

        Each item carries ``fx_rate_to_base`` and ``amount_base_cents``,
        resolved by the caller (``api/routers/finance.py`` validates that a
        foreign-currency item has a rate); this method stores them as given.
        The returned totals are base-currency totals.

        ``is_liquid`` (see ``_resolve_liquidity_flag``) is stored only when
        the database has the column; without it the flag is ignored, with a
        warning if the client asked for one, and every returned item reports
        ``is_liquid: None``."""
        flags_available = self.net_worth_liquidity_flags_available()
        with self._cursor() as cur:
            space_id = self._finance_space_id(cur, space)
            cur.execute(
                """
                INSERT INTO finance_net_worth_snapshots (snapshot_date, notes, space_id)
                VALUES (%s, %s, %s)
                ON CONFLICT (space_id, snapshot_date) DO UPDATE SET notes = EXCLUDED.notes
                RETURNING id, snapshot_date, notes, created_at
                """,
                (snapshot_date, notes, space_id),
            )
            snapshot = self._require_row(cur, "UPSERT finance_net_worth_snapshots")
            snapshot_id = snapshot["id"]

            # The classifications this snapshot already holds, read before the
            # wholesale replace below wipes them (see `_resolve_liquidity_flag`).
            stored_flags: dict[tuple[bool, str], bool] = {}
            if flags_available:
                cur.execute(
                    "SELECT is_asset, label, is_liquid FROM finance_net_worth_items "
                    "WHERE snapshot_id = %s AND is_liquid IS NOT NULL",
                    (snapshot_id,),
                )
                stored_flags = {
                    (row["is_asset"], row["label"].strip().lower()): row["is_liquid"] for row in cur.fetchall()
                }

            cur.execute("DELETE FROM finance_net_worth_items WHERE snapshot_id = %s", (snapshot_id,))

            if not flags_available and any(item.get("is_liquid") is not None for item in items):
                logger.warning(
                    "finance_net_worth_liquidity_ignored: finance_net_worth_items.is_liquid does not exist "
                    "(migration 0013 is not applied); the liquidity flags of this write were not stored"
                )

            prepared_items: list[dict[str, Any]] = []
            for item in items:
                values = (
                    snapshot_id,
                    item["is_asset"],
                    item["label"],
                    item.get("item_type", "other"),
                    item["amount_cents"],
                    item["currency"],
                    item.get("fx_rate_to_base"),
                    item.get("amount_base_cents"),
                )
                if flags_available:
                    cur.execute(
                        """
                        INSERT INTO finance_net_worth_items
                            (snapshot_id, is_asset, label, item_type, amount_cents, currency,
                             fx_rate_to_base, amount_base_cents, is_liquid)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                        RETURNING *
                        """,
                        (*values, self._resolve_liquidity_flag(item, stored_flags)),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO finance_net_worth_items
                            (snapshot_id, is_asset, label, item_type, amount_cents, currency,
                             fx_rate_to_base, amount_base_cents)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        RETURNING *
                        """,
                        values,
                    )
                prepared_item = self._require_row(cur, "INSERT INTO finance_net_worth_items")
                prepared_item.setdefault("is_liquid", None)
                prepared_items.append(prepared_item)

        # Same rule as the read query: an item with no usable base amount
        # contributes nothing rather than its raw native amount.
        total_assets_cents = sum(
            base_amount_cents(item) or 0 for item in prepared_items if item["is_asset"]
        )
        total_liabilities_cents = sum(
            base_amount_cents(item) or 0 for item in prepared_items if not item["is_asset"]
        )
        return {
            **snapshot,
            "items": prepared_items,
            "total_assets_cents": total_assets_cents,
            "total_liabilities_cents": total_liabilities_cents,
            "net_worth_cents": total_assets_cents - total_liabilities_cents,
        }

    def get_finance_goals(self, space: str = DEFAULT_SPACE_SLUG) -> list[dict[str, Any]]:
        query = sql.SQL(
            "SELECT * FROM finance_goals WHERE space_id = {space} "
            "ORDER BY is_achieved ASC, target_date ASC NULLS LAST"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (space,))
            return cur.fetchall()

    def upsert_finance_goal(self, row: dict[str, Any], space: str = DEFAULT_SPACE_SLUG) -> dict[str, Any]:
        """Create or edit a goal of ``space``; an id from another space is not found."""
        with self._cursor() as cur:
            return self._upsert_by_id_on(
                cur, "finance_goals", row, space_id=self._finance_space_id(cur, space)
            )
