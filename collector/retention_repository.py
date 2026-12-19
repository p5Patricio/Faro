"""Repository for ``retention_documents`` (``db/migrations/0018_retention_documents.sql``),
a ``LocalPostgresRepository`` subclass like ``collector/cfdi_repository.py``."""

from __future__ import annotations

from typing import Any

from psycopg import sql
from psycopg.types.json import Jsonb

from collector.local_repository import LocalPostgresRepository

# The scalar columns; ``details`` (the whole parsed document) and ``xml`` are stored beside them.
SUMMARY_COLUMNS = (
    "uuid", "year", "month_start", "month_end", "concept", "cve_retenc", "emitter_rfc", "receiver_rfc",
    "receiver_nationality", "receiver_is_generic", "operation_cents", "taxable_cents", "exempt_cents",
    "withheld_cents",
)


class RetentionRepository(LocalPostgresRepository):
    def table_exists(self) -> bool:
        return self.relation_exists("retention_documents")

    def insert_document(self, document: dict[str, Any], xml: str) -> bool:
        """Insert once per UUID; returns False when it was already imported."""
        columns = (*SUMMARY_COLUMNS, "details", "xml")
        values = [*(document[c] for c in SUMMARY_COLUMNS), Jsonb(document), xml]
        query = sql.SQL(
            "INSERT INTO retention_documents ({cols}) VALUES ({placeholders}) ON CONFLICT (uuid) DO NOTHING"
        ).format(
            cols=sql.SQL(", ").join(sql.Identifier(c) for c in columns),
            placeholders=sql.SQL(", ").join(sql.Placeholder() for _ in columns),
        )
        with self._cursor() as cur:
            cur.execute(query, values)
            return cur.rowcount == 1

    def get_documents(self, year: int) -> list[dict[str, Any]]:
        query = sql.SQL(
            "SELECT {cols}, details, imported_at FROM retention_documents "
            "WHERE year = %s ORDER BY month_start, concept, uuid"
        ).format(cols=sql.SQL(", ").join(sql.Identifier(c) for c in SUMMARY_COLUMNS))
        with self._cursor() as cur:
            cur.execute(query, (year,))
            return cur.fetchall()
