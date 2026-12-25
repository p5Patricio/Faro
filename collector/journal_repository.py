"""Repository for ``investment_decisions`` (``db/migrations/0024_decision_journal.sql``).
Rows are inserted and, only on their own day, deleted; never updated."""

from __future__ import annotations

from datetime import date
from typing import Any

from collector.simulator_repository import SimulatorRepository

_COLUMNS = "id, decided_on, ticker, action, thesis, change_my_mind, confidence_pct, created_at"


class JournalRepository(SimulatorRepository):
    """Extends the simulator's repository for its closes and live signals."""

    def tables_exist(self) -> bool:
        return self.relation_exists("investment_decisions")

    def list_decisions(self) -> list[dict[str, Any]]:
        with self._cursor() as cur:
            cur.execute(f"SELECT {_COLUMNS} FROM investment_decisions ORDER BY decided_on DESC, created_at DESC")
            return cur.fetchall()

    def add_decision(self, row: dict[str, Any]) -> dict[str, Any]:
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO investment_decisions (decided_on, ticker, action, thesis, change_my_mind, confidence_pct) "
                "VALUES (%(decided_on)s, %(ticker)s, %(action)s, %(thesis)s, %(change_my_mind)s, %(confidence_pct)s) "
                f"RETURNING {_COLUMNS}",
                row,
            )
            return self._require_row(cur, "investment_decisions insert")

    def get_decision(self, decision_id: str) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute(f"SELECT {_COLUMNS} FROM investment_decisions WHERE id = %s", (decision_id,))
            return cur.fetchone()

    def delete_decision(self, decision_id: str, day: date) -> bool:
        with self._cursor() as cur:
            cur.execute(
                "DELETE FROM investment_decisions WHERE id = %s AND decided_on = %s RETURNING id", (decision_id, day)
            )
            return cur.fetchone() is not None
