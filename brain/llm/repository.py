"""Repository for ``llm_calls`` and ``llm_outputs`` (``db/migrations/0019_llm.sql``).

Subclasses ``LocalPostgresRepository`` like ``collector/*_repository.py`` so it
reuses connection pooling, injected test connections, UUID string decoding, and
``LocalPostgresError`` (``RuntimeError``) wrapping.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Any

from psycopg.types.json import Jsonb

from brain.llm.config import budget_window_bounds
from collector.local_repository import LocalPostgresRepository

LLM_TABLES: tuple[str, ...] = ("llm_calls", "llm_outputs")


def _normalize_as_of(value: date | datetime) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)
    return datetime(value.year, value.month, value.day, tzinfo=UTC)


class LlmRepository(LocalPostgresRepository):
    def tables_exist(self) -> bool:
        return all(self.relation_exists(table) for table in LLM_TABLES)

    def count_calls_today(self, model: str, *, now: datetime | None = None) -> int:
        """Count non-skipped calls for ``model`` in the current Pacific-time day."""
        start, end = budget_window_bounds(now)
        with self._cursor() as cur:
            cur.execute(
                "SELECT count(*) AS total FROM llm_calls "
                "WHERE model = %s AND called_at >= %s AND called_at < %s AND status != 'skipped_budget'",
                (model, start, end),
            )
            row = cur.fetchone()
        return int(row["total"]) if row else 0

    def count_calls_today_by_model(
        self, models: Sequence[str], *, now: datetime | None = None
    ) -> dict[str, int]:
        """Batch count of today's non-skipped calls for the given model IDs."""
        counts = {model: 0 for model in models}
        if not models:
            return counts
        start, end = budget_window_bounds(now)
        with self._cursor() as cur:
            cur.execute(
                "SELECT model, count(*) AS total FROM llm_calls "
                "WHERE model = ANY(%s) AND called_at >= %s AND called_at < %s "
                "AND status != 'skipped_budget' GROUP BY model",
                (list(models), start, end),
            )
            for row in cur.fetchall():
                counts[row["model"]] = int(row["total"])
        return counts

    def insert_call(
        self,
        *,
        model: str,
        kind: str,
        status: str,
        input_tokens: int | None = None,
        output_tokens: int | None = None,
        error: str | None = None,
        called_at: datetime | None = None,
    ) -> str:
        with self._cursor() as cur:
            if called_at is None:
                cur.execute(
                    "INSERT INTO llm_calls (model, kind, called_at, status, input_tokens, output_tokens, error) "
                    "VALUES (%s, %s, clock_timestamp(), %s, %s, %s, %s) RETURNING id",
                    (model, kind, status, input_tokens, output_tokens, error),
                )
            else:
                cur.execute(
                    "INSERT INTO llm_calls (model, kind, called_at, status, input_tokens, output_tokens, error) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id",
                    (model, kind, called_at, status, input_tokens, output_tokens, error),
                )
            row = self._require_row(cur, "INSERT INTO llm_calls")
        return str(row["id"])

    def finish_call(
        self,
        call_id: str,
        *,
        status: str,
        input_tokens: int | None = None,
        output_tokens: int | None = None,
        error: str | None = None,
    ) -> None:
        """Write the outcome of a call whose row was inserted before the request."""
        with self._cursor() as cur:
            cur.execute(
                "UPDATE llm_calls SET status = %s, input_tokens = %s, output_tokens = %s, error = %s WHERE id = %s",
                (status, input_tokens, output_tokens, error, call_id),
            )

    def insert_output(
        self,
        *,
        kind: str,
        subject: str | None,
        as_of: date | datetime,
        model: str,
        prompt_version: str,
        payload: dict[str, Any],
        created_at: datetime | None = None,
    ) -> str | None:
        """Append a versioned LLM output without overwriting prior rows.

        Returns the new row's UUID string, or ``None`` if an output with the
        exact same ``(kind, subject, as_of, prompt_version)`` already exists.
        """
        normalized_as_of = _normalize_as_of(as_of)
        with self._cursor() as cur:
            if created_at is None:
                cur.execute(
                    "INSERT INTO llm_outputs (kind, subject, as_of, model, prompt_version, payload, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, %s, clock_timestamp()) "
                    "ON CONFLICT (kind, coalesce(subject, ''), as_of, prompt_version) DO NOTHING "
                    "RETURNING id",
                    (kind, subject, normalized_as_of, model, prompt_version, Jsonb(payload)),
                )
            else:
                cur.execute(
                    "INSERT INTO llm_outputs (kind, subject, as_of, model, prompt_version, payload, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s) "
                    "ON CONFLICT (kind, coalesce(subject, ''), as_of, prompt_version) DO NOTHING "
                    "RETURNING id",
                    (kind, subject, normalized_as_of, model, prompt_version, Jsonb(payload), created_at),
                )
            row = cur.fetchone()
        return str(row["id"]) if row else None

    def get_latest_output(self, kind: str, *, subject: str | None = None) -> dict[str, Any] | None:
        """Read the newest stored output for ``kind`` (and optional ``subject``)."""
        with self._cursor() as cur:
            if subject is None:
                cur.execute(
                    "SELECT id, kind, subject, as_of, model, prompt_version, payload, created_at "
                    "FROM llm_outputs WHERE kind = %s AND subject IS NULL "
                    "ORDER BY as_of DESC, created_at DESC LIMIT 1",
                    (kind,),
                )
            else:
                cur.execute(
                    "SELECT id, kind, subject, as_of, model, prompt_version, payload, created_at "
                    "FROM llm_outputs WHERE kind = %s AND subject = %s "
                    "ORDER BY as_of DESC, created_at DESC LIMIT 1",
                    (kind, subject),
                )
            return cur.fetchone()

    def list_outputs(self, kind: str, *, limit: int = 120) -> list[dict[str, Any]]:
        """Newest stored outputs of ``kind`` without a subject (at most ``limit``)."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, kind, as_of, model, prompt_version, payload, created_at FROM llm_outputs "
                "WHERE kind = %s AND subject IS NULL ORDER BY as_of DESC, created_at DESC LIMIT %s",
                (kind, limit),
            )
            return list(cur.fetchall())
