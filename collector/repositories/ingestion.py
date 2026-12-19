"""Ingestion-audit repository mixin.

Owns inserting and listing ``ingestion_runs`` audit records.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from psycopg import sql
from psycopg.types.json import Jsonb

from collector.repositories.base import _json_safe, _RepositoryBase, _timestamp_or_none, _where_clause


class IngestionMixin(_RepositoryBase):
    def insert_ingestion_run(
        self,
        source: str,
        endpoint: str,
        target_key: str,
        started_at: str | datetime,
        finished_at: str | datetime | None,
        status: str,
        http_status: int | None = None,
        rows_written: int = 0,
        request_count: int = 0,
        throttle_wait_seconds: float = 0.0,
        max_filed_date: str | datetime | None = None,
        error: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute(
                """
                INSERT INTO ingestion_runs
                    (source, endpoint, target_key, started_at, finished_at, status,
                     http_status, rows_written, request_count, throttle_wait_seconds,
                     max_filed_date, error, metadata)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING *
                """,
                (
                    source,
                    endpoint,
                    target_key,
                    _timestamp_or_none(started_at),
                    _timestamp_or_none(finished_at),
                    status,
                    http_status,
                    rows_written,
                    request_count,
                    throttle_wait_seconds,
                    _timestamp_or_none(max_filed_date),
                    error,
                    Jsonb(_json_safe(metadata or {})),
                ),
            )
            return cur.fetchone()

    def get_recent_ingestion_runs(
        self,
        source: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if source:
            conditions.append(sql.SQL("source = %s"))
            params.append(source)
        query = sql.SQL(
            "SELECT * FROM ingestion_runs{where} ORDER BY started_at DESC LIMIT %s"
        ).format(where=_where_clause(conditions))
        params.append(limit)
        with self._cursor() as cur:
            cur.execute(query, params)
            return cur.fetchall()
