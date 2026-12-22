"""Market-data repository mixin.

Owns assets, prices, features, labels, latest price pairs and timestamps,
market caps, and asset identifier resolution.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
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


class MarketDataMixin(_RepositoryBase):
    # -- Assets ------------------------------------------------------------

    def get_assets(self) -> list[dict[str, Any]]:
        with self._cursor() as cur:
            cur.execute("SELECT * FROM assets ORDER BY ticker ASC")
            return cur.fetchall()

    def get_or_create_asset(
        self,
        ticker: str,
        name: str | None = None,
        asset_class: str | None = None,
    ) -> str:
        normalized_ticker = ticker.upper()
        with self._cursor() as cur:
            cur.execute(
                """
                INSERT INTO assets (ticker, name, asset_class)
                VALUES (%s, %s, %s)
                ON CONFLICT (ticker) DO UPDATE SET ticker = EXCLUDED.ticker
                RETURNING id
                """,
                (normalized_ticker, name or normalized_ticker, asset_class or "unknown"),
            )
            row = self._require_row(cur, "UPSERT assets")
        return row["id"]

    def get_asset_id(self, ticker: str) -> str:
        normalized_ticker = ticker.upper()
        with self._cursor() as cur:
            cur.execute("SELECT id FROM assets WHERE ticker = %s", (normalized_ticker,))
            row = cur.fetchone()
        if not row:
            raise ValueError(f"Asset not found: {normalized_ticker}")
        return row["id"]

    def get_asset(self, ticker: str) -> dict[str, Any]:
        normalized_ticker = ticker.upper()
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, ticker, name, asset_class FROM assets WHERE ticker = %s",
                (normalized_ticker,),
            )
            row = cur.fetchone()
        if not row:
            raise ValueError(f"Asset not found: {normalized_ticker}")
        return row

    # -- Prices / features / labels -----------------------------------------

    def get_prices(self, asset_id: str, limit: int | None = None, ascending: bool = True) -> pd.DataFrame:
        params: list[Any] = [asset_id]
        query = sql.SQL(
            "SELECT timestamp, open, high, low, close, volume FROM prices "
            "WHERE asset_id = %s ORDER BY timestamp {order}{limit}"
        ).format(order=_order_sql(ascending), limit=_limit_clause(limit, params))
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def get_latest_price_pairs(self, asset_ids: list[str]) -> pd.DataFrame:
        """Latest close and the prior close for each of ``asset_ids``, in ONE
        query via a window function.

        Built for batch daily %-change computation across many assets at
        once -- e.g. the market heatmap (``api/routers/heatmap.py``), which
        needs a price + change_pct for ~100 tickers per request and would
        otherwise cost ~100 round trips through `get_prices`. Returns at most
        2 rows per asset (today's close and, when one exists, the prior
        close), ordered by asset_id then descending timestamp.
        """
        if not asset_ids:
            return pd.DataFrame(columns=["asset_id", "timestamp", "close"])
        query = """
            SELECT asset_id, timestamp, close
            FROM (
                SELECT asset_id, timestamp, close,
                       row_number() OVER (PARTITION BY asset_id ORDER BY timestamp DESC) AS rn
                FROM prices
                WHERE asset_id = ANY(%s)
            ) ranked
            WHERE rn <= 2
            ORDER BY asset_id, timestamp DESC
        """
        with self._cursor() as cur:
            cur.execute(query, (list(asset_ids),))
            rows = cur.fetchall()
        return pd.DataFrame(rows, columns=["asset_id", "timestamp", "close"])

    def daily_closes(
        self, tickers: list[str], *, since: date | None = None
    ) -> dict[str, list[tuple[date, Decimal]]]:
        """Ascending (UTC trading date, close) pairs per ticker; daily bars are
        stored at 00:00 UTC of their trading day. ``since`` limits the history."""
        series: dict[str, list[tuple[date, Decimal]]] = {ticker: [] for ticker in tickers}
        if not tickers:
            return series
        with self._cursor() as cur:
            cur.execute(
                "SELECT a.ticker, (p.timestamp AT TIME ZONE 'UTC')::date AS day, p.close::text AS close "
                "FROM prices p JOIN assets a ON a.id = p.asset_id "
                "WHERE a.ticker = ANY(%(tickers)s) AND p.close IS NOT NULL "
                "AND (%(since)s::date IS NULL OR p.timestamp >= %(since)s::date::timestamp AT TIME ZONE 'UTC') "
                "ORDER BY a.ticker, p.timestamp",
                {"tickers": tickers, "since": since},
            )
            for row in cur.fetchall():
                series[row["ticker"]].append((row["day"], Decimal(row["close"])))
        return series

    def get_features(
        self,
        asset_id: str,
        feature_set: str,
        limit: int | None = None,
        ascending: bool = True,
    ) -> pd.DataFrame:
        params: list[Any] = [asset_id, feature_set]
        query = sql.SQL(
            "SELECT timestamp, features FROM features_daily "
            "WHERE asset_id = %s AND feature_set = %s ORDER BY timestamp {order}{limit}"
        ).format(order=_order_sql(ascending), limit=_limit_clause(limit, params))
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def get_labels(
        self,
        asset_id: str,
        label_method: str,
        horizon: int,
        limit: int | None = None,
    ) -> pd.DataFrame:
        params: list[Any] = [asset_id, label_method, horizon]
        query = sql.SQL(
            "SELECT timestamp, label, outcome_return, label_exit_timestamp FROM labels_daily "
            "WHERE asset_id = %s AND label_method = %s AND horizon = %s ORDER BY timestamp ASC{limit}"
        ).format(limit=_limit_clause(limit, params))
        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
        return pd.DataFrame(rows)

    def upsert_prices(self, asset_id: str, prices: pd.DataFrame, batch_size: int = 500) -> int:
        if prices.empty:
            return 0
        required = {"timestamp", "open", "high", "low", "close", "volume"}
        missing = required - set(prices.columns)
        if missing:
            raise ValueError(f"prices DataFrame missing columns: {sorted(missing)}")

        clean = prices.sort_values("timestamp").drop_duplicates("timestamp", keep="last")
        rows = [
            {
                "asset_id": asset_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": int(row["volume"]) if pd.notna(row["volume"]) else 0,
            }
            for _, row in clean.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._upsert_batch("prices", chunk, ("asset_id", "timestamp"))
        return inserted

    def upsert_features(
        self,
        asset_id: str,
        features: pd.DataFrame,
        feature_columns: list[str],
        feature_set: str,
        batch_size: int = 500,
    ) -> int:
        required = {"timestamp", *feature_columns}
        missing = required - set(features.columns)
        if missing:
            raise ValueError(f"features DataFrame missing columns: {sorted(missing)}")

        clean = features.dropna(subset=feature_columns)
        rows = [
            {
                "asset_id": asset_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "feature_set": feature_set,
                "features": Jsonb({column: _json_value(row[column]) for column in feature_columns}),
            }
            for _, row in clean.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._upsert_batch("features_daily", chunk, ("asset_id", "timestamp", "feature_set"))
        return inserted

    def upsert_labels(
        self,
        asset_id: str,
        labels: pd.DataFrame,
        label_method: str,
        horizon: int,
        batch_size: int = 500,
    ) -> int:
        required = {"timestamp", "label"}
        missing = required - set(labels.columns)
        if missing:
            raise ValueError(f"labels DataFrame missing columns: {sorted(missing)}")

        clean = labels.dropna(subset=["label"])
        rows = [
            {
                "asset_id": asset_id,
                "timestamp": pd.Timestamp(row["timestamp"]).isoformat(),
                "label_method": label_method,
                "horizon": horizon,
                "label": str(row["label"]),
                "outcome_return": _json_value(
                    row["outcome_return"] if "outcome_return" in row else row.get("future_return")
                ),
                "label_exit_timestamp": _timestamp_or_none(row.get("label_exit_timestamp")),
                "metadata": Jsonb({}),
            }
            for _, row in clean.iterrows()
        ]

        inserted = 0
        for start in range(0, len(rows), batch_size):
            chunk = rows[start : start + batch_size]
            inserted += self._upsert_batch(
                "labels_daily", chunk, ("asset_id", "timestamp", "label_method", "horizon")
            )
        return inserted

    # -- Market caps (db/migrations/0015_asset_market_caps.sql) ----------------

    def insert_asset_market_cap(self, asset_id: str, market_cap: float, currency: str, source: str) -> None:
        """Append one market-cap reading (a new row per fetch, never an overwrite).
        ``clock_timestamp()`` rather than the column default ``now()``, which is
        frozen per transaction and would collide on the ``(asset_id, fetched_at)``
        key for two readings inside one transaction."""
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO asset_market_caps (asset_id, fetched_at, market_cap, currency, source) "
                "VALUES (%s, clock_timestamp(), %s, %s, %s)",
                (asset_id, market_cap, currency, source),
            )

    # Yahoo re-derives some amounts on every download (differences around 0.01 %); only a change
    # above this relative size is a real correction worth a new row.
    DIVIDEND_CORRECTION_TOLERANCE = Decimal("0.005")

    def insert_dividends(
        self, asset_id: str, dividends: list[tuple[date, Decimal]], currency: str, source: str
    ) -> int:
        """Append dividend rows (ex_date, amount per share). An ex-date already stored with
        (nearly) the same newest amount is skipped. Returns how many rows were new."""
        if not dividends:
            return 0
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (ex_date) ex_date, amount::text AS amount FROM asset_dividends "
                "WHERE asset_id = %s ORDER BY ex_date, fetched_at DESC",
                (asset_id,),
            )
            stored = {row["ex_date"]: Decimal(row["amount"]) for row in cur.fetchall()}
            fresh = [
                (ex_date, amount) for ex_date, amount in dividends
                if ex_date not in stored
                or abs(amount - stored[ex_date]) > stored[ex_date] * self.DIVIDEND_CORRECTION_TOLERANCE
            ]
            if not fresh:
                return 0
            cur.executemany(
                # clock_timestamp(), not now(): a correction inserted in the same transaction must sort newer.
                "INSERT INTO asset_dividends (asset_id, ex_date, amount, currency, source, fetched_at) "
                "VALUES (%s, %s, %s, %s, %s, clock_timestamp()) ON CONFLICT DO NOTHING",
                [(asset_id, ex_date, amount, currency, source) for ex_date, amount in fresh],
            )
            return max(cur.rowcount, 0)

    def get_latest_market_caps(self, asset_ids: list[str]) -> dict[str, float]:
        """Latest stored market cap per asset, in ONE query (assets without a row
        are absent). Returns ``{}`` while ``asset_market_caps`` does not exist yet
        (migration 0015 not applied), so the heatmap keeps serving its flagged
        placeholder estimate instead of failing."""
        if not asset_ids or not self.relation_exists("asset_market_caps"):
            return {}
        query = (
            "SELECT DISTINCT ON (asset_id) asset_id, market_cap FROM asset_market_caps "
            "WHERE asset_id = ANY(%s) ORDER BY asset_id, fetched_at DESC"
        )
        with self._cursor() as cur:
            cur.execute(query, (list(asset_ids),))
            rows = cur.fetchall()
        return {row["asset_id"]: float(row["market_cap"]) for row in rows}

    def get_latest_price_timestamps(self) -> list[dict[str, Any]]:
        """One row per asset for the staleness check -- including assets with
        zero prices, distinguished from stale via the LEFT JOIN."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT a.id AS asset_id, a.ticker, max(p.timestamp) AS latest_price_at "
                "FROM assets a LEFT JOIN prices p ON p.asset_id = a.id "
                "GROUP BY a.id, a.ticker ORDER BY a.ticker ASC"
            )
            return cur.fetchall()

    # -- Asset identifiers ---------------------------------------------------

    def upsert_asset_identifiers(self, rows: list[dict[str, Any]], batch_size: int = 500) -> int:
        if not rows:
            return 0

        prepared = [
            {
                "asset_id": row["asset_id"],
                "id_type": row["id_type"],
                "id_value": row["id_value"],
                "source": row["source"],
                "metadata": Jsonb(_json_safe(row.get("metadata", {}))),
            }
            for row in rows
        ]

        upserted = 0
        for start in range(0, len(prepared), batch_size):
            chunk = prepared[start : start + batch_size]
            upserted += self._upsert_batch("asset_identifiers", chunk, ("asset_id", "id_type"))
        return upserted

    def get_asset_identifiers(self, id_type: str | None = None) -> list[dict[str, Any]]:
        conditions: list[sql.Composable] = []
        params: list[Any] = []
        if id_type:
            conditions.append(sql.SQL("id_type = %s"))
            params.append(id_type)
        query = sql.SQL("SELECT * FROM asset_identifiers{where} ORDER BY asset_id ASC, id_type ASC").format(
            where=_where_clause(conditions)
        )
        with self._cursor() as cur:
            cur.execute(query, params)
            return cur.fetchall()

    def resolve_asset_by_identifier(self, id_type: str, id_value: str) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute(
                """
                SELECT a.* FROM assets a
                JOIN asset_identifiers ai ON ai.asset_id = a.id
                WHERE ai.id_type = %s AND ai.id_value = %s
                ORDER BY a.ticker ASC
                LIMIT 1
                """,
                (id_type, id_value),
            )
            return cur.fetchone()
