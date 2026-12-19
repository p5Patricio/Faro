"""Models, predictions, and backtests repository mixin.

Owns model runs, predictions, prediction feedback views, backtest runs,
and backtest trades.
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


class ModelsMixin(_RepositoryBase):
    # -- Model runs / predictions --------------------------------------------

    def create_model_run(
        self,
        model_name: str,
        model_version: str,
        feature_set: str,
        label_method: str,
        horizon: int,
        train_start: str | datetime | None = None,
        train_end: str | datetime | None = None,
        params: dict[str, Any] | None = None,
        metrics: dict[str, Any] | None = None,
        artifact_uri: str | None = None,
    ) -> str:
        with self._cursor() as cur:
            cur.execute(
                """
                INSERT INTO model_runs
                    (model_name, model_version, feature_set, label_method, horizon,
                     train_start, train_end, params, metrics, artifact_uri)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (model_name, model_version) DO UPDATE SET model_name = EXCLUDED.model_name
                RETURNING id
                """,
                (
                    model_name,
                    model_version,
                    feature_set,
                    label_method,
                    horizon,
                    _timestamp_or_none(train_start),
                    _timestamp_or_none(train_end),
                    Jsonb(_json_safe(params or {})),
                    Jsonb(_json_safe(metrics or {})),
                    artifact_uri,
                ),
            )
            row = self._require_row(cur, "INSERT INTO model_runs")
        return row["id"]

    def get_model_run(self, model_name: str, model_version: str) -> dict[str, Any]:
        with self._cursor() as cur:
            cur.execute(
                "SELECT * FROM model_runs WHERE model_name = %s AND model_version = %s",
                (model_name, model_version),
            )
            row = cur.fetchone()
        if not row:
            raise ValueError(f"Model run not found: {model_name}:{model_version}")
        return row

    def get_model_runs(
        self,
        model_name: str | None = None,
        model_version: str | None = None,
        limit: int | None = None,
        ascending: bool = False,
    ) -> list[dict[str, Any]]:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if model_name:
            conditions.append(sql.SQL("model_name = %s"))
            params.append(model_name)
        if model_version:
            conditions.append(sql.SQL("model_version = %s"))
            params.append(model_version)
        query = sql.SQL("SELECT * FROM model_runs{where} ORDER BY created_at {order}{limit}").format(
            where=_where_clause(conditions),
            order=_order_sql(ascending),
            limit=_limit_clause(limit, params),
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            return cur.fetchall()

    def update_model_run_artifact_uri(self, model_run_id: str, artifact_uri: str) -> dict[str, Any]:
        with self._cursor() as cur:
            cur.execute(
                "UPDATE model_runs SET artifact_uri = %s WHERE id = %s RETURNING *",
                (artifact_uri, model_run_id),
            )
            row = cur.fetchone()
        if not row:
            raise RuntimeError(f"Model run not found: {model_run_id}")
        return row

    def upsert_predictions(
        self,
        asset_id: str,
        model_run_id: str,
        predictions: pd.DataFrame,
        batch_size: int = 500,
    ) -> int:
        required = {"timestamp", "action", "confidence", "probabilities"}
        missing = required - set(predictions.columns)
        if missing:
            raise ValueError(f"predictions DataFrame missing columns: {sorted(missing)}")

        rows = [
            {
                "asset_id": asset_id,
                "model_run_id": model_run_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "action": str(row["action"]),
                "confidence": _json_value(row["confidence"]),
                "expected_return": _json_value(row.get("expected_return")),
                "expected_risk": _json_value(row.get("expected_risk")),
                "probabilities": Jsonb(_json_safe(row["probabilities"])),
                "metadata": Jsonb(_json_safe(row.get("metadata", {}))),
            }
            for _, row in predictions.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._upsert_batch(
                "predictions", chunk, ("asset_id", "model_run_id", "timestamp")
            )
        return inserted

    def get_prediction_feedback(
        self,
        model_name: str | None = None,
        model_version: str | None = None,
        asset_id: str | None = None,
        only_evaluated: bool = True,
        limit: int | None = None,
        ascending: bool = True,
    ) -> pd.DataFrame:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if model_name:
            conditions.append(sql.SQL("model_name = %s"))
            params.append(model_name)
        if model_version:
            conditions.append(sql.SQL("model_version = %s"))
            params.append(model_version)
        if asset_id:
            conditions.append(sql.SQL("asset_id = %s"))
            params.append(asset_id)
        if only_evaluated:
            conditions.append(sql.SQL("actual_label IS NOT NULL"))
        query = sql.SQL(
            "SELECT * FROM prediction_feedback{where} ORDER BY timestamp {order}{limit}"
        ).format(
            where=_where_clause(conditions),
            order=_order_sql(ascending),
            limit=_limit_clause(limit, params),
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def get_latest_prediction(
        self,
        asset_id: str,
        model_name: str | None = None,
        model_version: str | None = None,
    ) -> dict[str, Any] | None:
        conditions: list[sql.Composable] = [sql.SQL("asset_id = %s")]
        params: list[Any] = [asset_id]
        if model_name:
            conditions.append(sql.SQL("model_name = %s"))
            params.append(model_name)
        if model_version:
            conditions.append(sql.SQL("model_version = %s"))
            params.append(model_version)
        query = sql.SQL(
            "SELECT * FROM prediction_feedback{where} ORDER BY timestamp DESC LIMIT 1"
        ).format(where=_where_clause(conditions))
        with self._cursor() as cur:
            cur.execute(query, params)
            return cur.fetchone()

    # -- Backtests -----------------------------------------------------------

    def create_backtest(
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
                INSERT INTO backtests (name, model_run_id, asset_id, started_at, ended_at, params, metrics)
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
            row = self._require_row(cur, "INSERT INTO backtests")
        return row["id"]

    def get_backtests(
        self,
        asset_id: str | None = None,
        model_run_id: str | None = None,
        limit: int | None = None,
        ascending: bool = False,
    ) -> pd.DataFrame:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if asset_id:
            conditions.append(sql.SQL("b.asset_id = %s"))
            params.append(asset_id)
        if model_run_id:
            conditions.append(sql.SQL("b.model_run_id = %s"))
            params.append(model_run_id)
        query = sql.SQL(
            "SELECT b.*, "
            "CASE WHEN mr.id IS NULL THEN NULL ELSE jsonb_build_object("
            "'model_name', mr.model_name, 'model_version', mr.model_version, "
            "'feature_set', mr.feature_set, 'label_method', mr.label_method, "
            "'horizon', mr.horizon) END AS model_runs "
            "FROM backtests b LEFT JOIN model_runs mr ON mr.id = b.model_run_id"
            "{where} ORDER BY b.created_at {order}{limit}"
        ).format(
            where=_where_clause(conditions),
            order=_order_sql(ascending),
            limit=_limit_clause(limit, params),
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def insert_backtest_trades(
        self,
        backtest_id: str,
        asset_id: str | None,
        trades: pd.DataFrame,
        batch_size: int = 500,
    ) -> int:
        if trades.empty:
            return 0
        required = {"timestamp", "action", "confidence", "gross_return", "net_return", "cost", "equity"}
        missing = required - set(trades.columns)
        if missing:
            raise ValueError(f"trades DataFrame missing columns: {sorted(missing)}")

        rows = [
            {
                "backtest_id": backtest_id,
                "asset_id": asset_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "action": str(row["action"]),
                "confidence": _json_value(row["confidence"]),
                "gross_return": _json_value(row["gross_return"]),
                "net_return": _json_value(row["net_return"]),
                "cost": _json_value(row["cost"]),
                "equity": _json_value(row["equity"]),
                "metadata": Jsonb(_json_safe(row.get("metadata", {}))),
            }
            for _, row in trades.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._insert_batch("backtest_trades", chunk)
        return inserted
