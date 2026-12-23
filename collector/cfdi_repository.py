"""Repository for ``cfdi_documents`` (``db/migrations/0017_cfdi_documents.sql``),
a ``LocalPostgresRepository`` subclass like ``collector/macro_repository.py``."""

from __future__ import annotations

from typing import Any

from psycopg import sql
from psycopg.types.json import Jsonb

from collector.local_repository import LocalPostgresRepository

_COLUMNS = (
    "uuid", "version", "issued_at", "invoice_type", "issuer_rfc", "issuer_name", "receiver_rfc", "uso_cfdi",
    "payment_form", "payment_method", "currency", "exchange_rate", "subtotal_cents", "total_cents", "concepts",
    "source_filename",
)


class CfdiRepository(LocalPostgresRepository):
    def table_exists(self) -> bool:
        return self.relation_exists("cfdi_documents")

    def insert_document(self, document: dict[str, Any]) -> bool:
        """Insert once per UUID; returns False when it was already imported.

        Invoices stored before quantities were kept get their lines completed when
        the same file is imported again (same UUID and total)."""
        values = [Jsonb(document[c]) if c == "concepts" else document.get(c) for c in _COLUMNS]
        query = sql.SQL(
            "INSERT INTO cfdi_documents ({cols}) VALUES ({placeholders}) ON CONFLICT (uuid) "
            "DO UPDATE SET concepts = EXCLUDED.concepts "
            "WHERE cfdi_documents.total_cents = EXCLUDED.total_cents "
            "AND jsonb_path_exists(cfdi_documents.concepts, '$[*] ? (!exists(@.cantidad))') "
            "RETURNING (xmax = 0) AS created"
        ).format(
            cols=sql.SQL(", ").join(sql.Identifier(c) for c in _COLUMNS),
            placeholders=sql.SQL(", ").join(sql.Placeholder() for _ in _COLUMNS),
        )
        with self._cursor() as cur:
            cur.execute(query, values)
            row = cur.fetchone()
            return bool(row and row["created"])

    def get_documents(self, year: int) -> list[dict[str, Any]]:
        with self._cursor() as cur:
            cur.execute(
                "SELECT uuid, issued_at, invoice_type, issuer_rfc, issuer_name, receiver_rfc, uso_cfdi, "
                "payment_form, payment_method, currency, exchange_rate::text AS exchange_rate, subtotal_cents, "
                "total_cents, concepts, source_filename FROM cfdi_documents "
                "WHERE issued_at >= make_date(%s, 1, 1) AND issued_at < make_date(%s + 1, 1, 1) ORDER BY issued_at",
                (year, year),
            )
            rows = cur.fetchall()
        for row in rows:
            row["currency"] = row["currency"].strip()
        return rows
