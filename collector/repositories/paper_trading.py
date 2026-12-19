"""Paper-trading repository mixin.

Owns paper-trading simulation runs and their timeline events.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pandas as pd
from psycopg import sql
from psycopg.types.json import Jsonb

from collector.repositories.base import (
    _json_safe,
    _json_value,
    _limit_clause,
    _order_sql,
    _RepositoryBase,
    _timestamp_or_none,
    _where_clause,
)


class PaperTradingMixin(_RepositoryBase):
    def create_paper_trading_run(
        self,
        name: str,
        model_run_id: str | None,
        asset_id: str | None,
        metrics: dict[str, Any],
        params: dict[str, Any] | None = None,
        started_at: str | datetime | None = None,
        ended_at: str | datetime | None = None,
    ) -> str:
        with self._cursor() as cur:
            cur.execute(
                """
                INSERT INTO paper_trading_runs
                    (name, model_run_id, asset_id, started_at, ended_at, params, metrics)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    name,
                    model_run_id,
                    asset_id,
                    _timestamp_or_none(started_at),
                    _timestamp_or_none(ended_at),
                    Jsonb(_json_safe(params or {})),
                    Jsonb(_json_safe(metrics)),
                ),
            )
            row = self._require_row(cur, "INSERT INTO paper_trading_runs")
        return row["id"]

    def get_paper_trading_runs(
        self,
        asset_id: str | None = None,
        model_run_id: str | None = None,
        limit: int | None = None,
        ascending: bool = False,
    ) -> pd.DataFrame:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if asset_id:
            conditions.append(sql.SQL("pr.asset_id = %s"))
            params.append(asset_id)
        if model_run_id:
            conditions.append(sql.SQL("pr.model_run_id = %s"))
            params.append(model_run_id)
        query = sql.SQL(
            "SELECT pr.*, "
            "CASE WHEN mr.id IS NULL THEN NULL ELSE jsonb_build_object("
            "'model_name', mr.model_name, 'model_version', mr.model_version, "
            "'feature_set', mr.feature_set, 'label_method', mr.label_method, "
            "'horizon', mr.horizon) END AS model_runs "
            "FROM paper_trading_runs pr LEFT JOIN model_runs mr ON mr.id = pr.model_run_id"
            "{where} ORDER BY pr.created_at {order}{limit}"
        ).format(
            where=_where_clause(conditions),
            order=_order_sql(ascending),
            limit=_limit_clause(limit, params),
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def insert_paper_trading_events(
        self,
        paper_trading_run_id: str,
        asset_id: str | None,
        timeline: pd.DataFrame,
        batch_size: int = 500,
    ) -> int:
        if timeline.empty:
            return 0
        required = {
            "timestamp",
            "action",
            "confidence",
            "price",
            "mark_return",
            "exposure",
            "exposure_delta",
            "cost",
            "equity",
            "position_state",
        }
        missing = required - set(timeline.columns)
        if missing:
            raise ValueError(f"timeline DataFrame missing columns: {sorted(missing)}")

        rows = [
            {
                "paper_trading_run_id": paper_trading_run_id,
                "asset_id": asset_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "action": str(row["action"]),
                "confidence": _json_value(row["confidence"]),
                "price": _json_value(row["price"]),
                "mark_return": _json_value(row["mark_return"]),
                "exposure": _json_value(row["exposure"]),
                "exposure_delta": _json_value(row["exposure_delta"]),
                "cost": _json_value(row["cost"]),
                "equity": _json_value(row["equity"]),
                "position_state": str(row["position_state"]),
                "metadata": Jsonb(_json_safe(row.get("metadata", {}))),
            }
            for _, row in timeline.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._insert_batch("paper_trading_events", chunk)
        return inserted
