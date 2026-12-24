"""Personal-finance auto-categorization repository mixin (migration 0021).

Rule storage, rule application to uncategorized rows, and the monthly trend
read the dashboard's "last N months" chart uses.
"""

from __future__ import annotations

from typing import Any

from psycopg import sql

from brain.finance.categorize import match_category, normalize_merchant
from collector.repositories.base import DEFAULT_SPACE_SLUG, SPACE_ID_SQL, _RepositoryBase

LEARNED_PRIORITY = 10


class FinanceCategorizationMixin(_RepositoryBase):
    def finance_category_rules_available(self) -> bool:
        """Whether migration 0021 is applied (not cached, like the 0020 probe's
        negative answer, so applying it needs no restart)."""
        return self.relation_exists("finance_category_rules")

    def finance_category_exists(self, category_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute("SELECT 1 FROM finance_categories WHERE id = %s AND is_active", (category_id,))
            return cur.fetchone() is not None

    def list_category_rules(self, space: str = DEFAULT_SPACE_SLUG) -> list[dict[str, Any]]:
        """Global seed rules plus the learned rules of ``space``, in matching order."""
        query = sql.SQL(
            "SELECT id, space_id, pattern, kind, category_id, priority, source FROM finance_category_rules "
            "WHERE space_id IS NULL OR space_id = {space} ORDER BY priority ASC, length(pattern) DESC, pattern ASC"
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (space,))
            return cur.fetchall()

    def upsert_category_rule(
        self, pattern: str, category_id: str, kind: str | None, space: str = DEFAULT_SPACE_SLUG
    ) -> dict[str, Any]:
        """Create (or repoint) the learned rule for ``pattern``; idempotent.
        The pattern is stored normalized."""
        with self._cursor() as cur:
            space_id = self._finance_space_id(cur, space)
            cur.execute(
                """
                INSERT INTO finance_category_rules (space_id, pattern, kind, category_id, priority, source)
                VALUES (%s, %s, %s, %s, %s, 'learned')
                ON CONFLICT (coalesce(space_id, '00000000-0000-0000-0000-000000000000'::uuid),
                             lower(pattern), coalesce(kind, ''))
                DO UPDATE SET category_id = excluded.category_id, priority = excluded.priority
                RETURNING id, space_id, pattern, kind, category_id, priority, source
                """,
                (space_id, normalize_merchant(pattern), kind, category_id, LEARNED_PRIORITY),
            )
            return self._require_row(cur, "UPSERT finance_category_rules")

    def _uncategorized_conditions(self, month: str | None) -> list[sql.Composable]:
        conditions: list[sql.Composable] = [
            sql.SQL("t.deleted_at IS NULL"),
            sql.SQL("t.category_id IS NULL"),
            sql.SQL("t.kind IN ('income', 'expense')"),
            sql.SQL("t.space_id = {space}").format(space=SPACE_ID_SQL),
        ]
        if month:
            conditions.append(
                sql.SQL("t.occurred_at >= %s::date AND t.occurred_at < (%s::date + interval '1 month')")
            )
        return conditions

    def count_uncategorized(self, space: str = DEFAULT_SPACE_SLUG, month: str | None = None) -> int:
        conditions = self._uncategorized_conditions(month)
        params: list[Any] = [space]
        if month:
            params.extend([f"{month}-01", f"{month}-01"])
        query = sql.SQL("SELECT count(*) AS n FROM finance_transactions t WHERE {where}").format(
            where=sql.SQL(" AND ").join(conditions)
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            row = cur.fetchone()
            return int(row["n"]) if row else 0

    def list_uncategorized(self, space: str, month: str) -> list[dict[str, Any]]:
        """Kind and merchant of the month's uncategorized income/expense rows."""
        query = sql.SQL("SELECT t.kind, t.merchant FROM finance_transactions t WHERE {where}").format(
            where=sql.SQL(" AND ").join(self._uncategorized_conditions(month))
        )
        with self._cursor() as cur:
            cur.execute(query, [space, f"{month}-01", f"{month}-01"])
            return cur.fetchall()

    def apply_category_rules(self, space: str = DEFAULT_SPACE_SLUG, month: str | None = None) -> dict[str, int]:
        """Categorize the uncategorized income/expense rows of ``space`` (and
        ``month``) that a rule matches. Never touches a row that already has a
        category."""
        rules = self.list_category_rules(space)
        conditions = self._uncategorized_conditions(month)
        params: list[Any] = [space]
        if month:
            params.extend([f"{month}-01", f"{month}-01"])
        select = sql.SQL("SELECT t.id, t.kind, t.merchant FROM finance_transactions t WHERE {where}").format(
            where=sql.SQL(" AND ").join(conditions)
        )
        with self._cursor() as cur:
            cur.execute(select, params)
            rows = cur.fetchall()
            categorized = 0
            for row in rows:
                category_id = match_category(row["merchant"], row["kind"], rules)
                if category_id is None:
                    continue
                cur.execute(
                    "UPDATE finance_transactions SET category_id = %s WHERE id = %s AND category_id IS NULL",
                    (category_id, row["id"]),
                )
                categorized += cur.rowcount
        return {"categorized": categorized, "remaining": len(rows) - categorized}

    def finance_trend(self, space: str, months: int, end_month: str) -> list[dict[str, Any]]:
        """Income and expense per month (base cents), oldest to newest, empty
        months as 0; transfers and deleted rows excluded."""
        end_start = f"{end_month}-01"
        query = sql.SQL(
            """
            SELECT to_char(m.month_start, 'YYYY-MM') AS month,
                   coalesce(sum(t.amount_base_cents) FILTER (WHERE t.kind = 'income'), 0)::bigint AS income_cents,
                   coalesce(sum(t.amount_base_cents) FILTER (WHERE t.kind = 'expense'), 0)::bigint AS expense_cents
            FROM generate_series(%s::date - make_interval(months => %s), %s::date, interval '1 month') AS m(month_start)
            LEFT JOIN finance_transactions t
              ON t.deleted_at IS NULL AND t.kind IN ('income', 'expense')
             AND t.space_id = {space}
             AND t.occurred_at >= m.month_start AND t.occurred_at < m.month_start + interval '1 month'
            GROUP BY m.month_start ORDER BY m.month_start ASC
            """
        ).format(space=SPACE_ID_SQL)
        with self._cursor() as cur:
            cur.execute(query, (end_start, months - 1, end_start, space))
            return cur.fetchall()
