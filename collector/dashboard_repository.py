"""Read-only repository queries for the home dashboard summary endpoints
(``api/routers/dashboard.py``).

Subclasses ``LocalPostgresRepository`` to reuse ``_cursor`` (pool or injected
connection, ``dict_row``, UUID-as-str loader, ``LocalPostgresError`` wrapping).
Price/numeric columns are cast to ``text`` in SQL and parsed into ``Decimal``
because the base cursor registers ``numeric -> float`` for pandas OHLCV frames.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from brain.signals import BENCHMARK, LICENSE_WINDOW, evaluate_licenses
from collector.local_repository import LocalPostgresRepository


class DashboardRepository(LocalPostgresRepository):
    def get_latest_predictions(self) -> list[dict[str, Any]]:
        """Newest prediction per asset joined with asset metadata. Tie-breaks
        same-bar predictions across model runs by ``created_at DESC, id DESC``."""
        query = """
            SELECT DISTINCT ON (p.asset_id)
                a.ticker, a.name, a.asset_class, p.action,
                p.confidence::text AS confidence,
                p.expected_return::text AS expected_return,
                p.timestamp AS predicted_at
            FROM predictions p
            JOIN assets a ON a.id = p.asset_id
            ORDER BY p.asset_id, p.timestamp DESC, p.created_at DESC, p.id DESC
        """
        with self._cursor() as cur:
            cur.execute(query)
            return cur.fetchall()

    def get_signal_licenses(self) -> dict[str, dict[str, Any]]:
        """License per ticker from its evaluated BUY/SELL calls (``brain/signals.py``).
        One call per ticker and day: the newest, as the dashboard shows it."""
        since = datetime.now(tz=UTC) - LICENSE_WINDOW
        with self._cursor() as cur:
            cur.execute(
                """
                SELECT ticker, action, day, exit_day, outcome_return FROM (
                    SELECT DISTINCT ON (p.asset_id, p.timestamp)
                        a.ticker, upper(p.action) AS action, (p.timestamp AT TIME ZONE 'UTC')::date AS day,
                        (l.label_exit_timestamp AT TIME ZONE 'UTC')::date AS exit_day,
                        l.outcome_return::text AS outcome_return
                    FROM predictions p
                    JOIN assets a ON a.id = p.asset_id
                    JOIN model_runs mr ON mr.id = p.model_run_id
                    JOIN labels_daily l ON l.asset_id = p.asset_id AND l.timestamp = p.timestamp
                        AND l.label_method = mr.label_method AND l.horizon = mr.horizon
                    WHERE p.timestamp >= %s
                    ORDER BY p.asset_id, p.timestamp, p.created_at DESC, p.id DESC
                ) latest
                WHERE action IN ('BUY', 'SELL') AND exit_day IS NOT NULL AND outcome_return IS NOT NULL
                """,
                (since,),
            )
            calls = cur.fetchall()
        index = self.daily_closes([BENCHMARK], since=(since - timedelta(days=7)).date())
        return evaluate_licenses(calls, index[BENCHMARK])

    def get_crypto_price_series(self, sparkline_limit: int = 30) -> list[dict[str, Any]]:
        """Every crypto asset with up to ``sparkline_limit`` recent closes
        ordered chronologically ascending (oldest to newest), decoded as ``Decimal``."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT id, ticker, name FROM assets "
                "WHERE lower(coalesce(asset_class, '')) = 'crypto' ORDER BY ticker ASC"
            )
            assets = cur.fetchall()
            if not assets:
                return []

            asset_ids = [str(row["id"]) for row in assets]
            cur.execute(
                """
                SELECT asset_id, timestamp, close::text AS close
                FROM (
                    SELECT asset_id, timestamp, close,
                           row_number() OVER (PARTITION BY asset_id ORDER BY timestamp DESC) AS rn
                    FROM prices WHERE asset_id = ANY(%s) AND close IS NOT NULL
                ) ranked
                WHERE rn <= %s ORDER BY asset_id, timestamp ASC
                """,
                (asset_ids, sparkline_limit),
            )
            price_rows = cur.fetchall()

        closes_by_asset: dict[str, list[tuple[datetime, Decimal]]] = {}
        for row in price_rows:
            closes_by_asset.setdefault(str(row["asset_id"]), []).append(
                (row["timestamp"], Decimal(row["close"]))
            )
        return [
            {
                "ticker": asset["ticker"],
                "name": asset["name"] or asset["ticker"],
                "closes": closes_by_asset.get(str(asset["id"]), []),
            }
            for asset in assets
        ]

    def get_recent_news(
        self, *, limit: int = 20, ticker: str | None = None
    ) -> tuple[list[dict[str, Any]], dict[str, int], bool]:
        """Newest headlines, 7-day sentiment counts, and whether ``news_headlines`` has rows."""
        with self._cursor() as cur:
            cur.execute("SELECT EXISTS (SELECT 1 FROM news_headlines LIMIT 1) AS has_rows")
            has_rows_row = cur.fetchone()
            has_rows = bool(has_rows_row["has_rows"]) if has_rows_row is not None else False

            where_ticker = "WHERE upper(a.ticker) = %s" if ticker else ""
            params: list[Any] = [ticker] if ticker else []
            cur.execute(
                f"""
                SELECT a.ticker, nh.headline, nh.source, nh.url,
                       nh.published_at, nh.sentiment_score, nh.sentiment_label
                FROM news_headlines nh
                JOIN assets a ON a.id = nh.asset_id
                {where_ticker}
                ORDER BY nh.published_at DESC, nh.id DESC LIMIT %s
                """,
                [*params, limit],
            )
            items = cur.fetchall()

            summary_where = "WHERE nh.published_at >= now() - interval '7 days'"
            summary_params: list[Any] = []
            if ticker:
                summary_where += " AND upper(a.ticker) = %s"
                summary_params.append(ticker)
            cur.execute(
                f"""
                SELECT
                    count(*) FILTER (WHERE lower(coalesce(nh.sentiment_label, '')) = 'positive') AS positive,
                    count(*) FILTER (WHERE lower(coalesce(nh.sentiment_label, '')) = 'neutral') AS neutral,
                    count(*) FILTER (WHERE lower(coalesce(nh.sentiment_label, '')) = 'negative') AS negative,
                    count(*) FILTER (
                        WHERE nh.sentiment_label IS NULL
                           OR lower(nh.sentiment_label) NOT IN ('positive', 'neutral', 'negative')
                    ) AS unscored,
                    count(*) AS total
                FROM news_headlines nh
                JOIN assets a ON a.id = nh.asset_id
                {summary_where}
                """,
                summary_params,
            )
            counts = self._require_row(cur, "news sentiment summary")

        summary = {
            "window_days": 7,
            "positive": int(counts["positive"]),
            "neutral": int(counts["neutral"]),
            "negative": int(counts["negative"]),
            "unscored": int(counts["unscored"]),
            "total": int(counts["total"]),
        }
        return items, summary, has_rows

    def _max_timestamp(self, query: str, params: tuple[Any, ...] = ()) -> datetime | None:
        with self._cursor() as cur:
            cur.execute(query, params)
            row = cur.fetchone()
        return row["last_run_at"] if row else None

    def get_job_last_runs(self) -> dict[str, datetime | None]:
        """Best available ``last_run_at`` per scheduled job from existing tables."""
        last_runs: dict[str, datetime | None] = {
            "daily_cycle": None,
            "daily_analysis": None,
            "weekly_retrain": None,
            "fundamental_ingestion": None,
            "news_ingestion": None,
            "news_digest": None,
            "telegram_bot_sync": None,
            # ops/backup_db.py writes only to local disk, never to Postgres.
            "daily_backup": None,
        }
        if self.relation_exists("predictions"):
            last_runs["daily_cycle"] = self._max_timestamp(
                "SELECT max(created_at) AS last_run_at FROM predictions"
            )
        if self.relation_exists("model_runs"):
            last_runs["weekly_retrain"] = self._max_timestamp(
                "SELECT max(created_at) AS last_run_at FROM model_runs"
            )
        if self.relation_exists("ingestion_runs"):
            last_runs["fundamental_ingestion"] = self._max_timestamp(
                "SELECT max(coalesce(finished_at, started_at)) AS last_run_at "
                "FROM ingestion_runs WHERE source = %s",
                ("sec_edgar",),
            )
        if self.relation_exists("news_headlines"):
            last_runs["news_ingestion"] = self._max_timestamp(
                "SELECT max(ingested_at) AS last_run_at FROM news_headlines"
            )
        if self.relation_exists("llm_outputs"):
            last_runs["news_digest"] = self._max_timestamp(
                "SELECT max(created_at) AS last_run_at FROM llm_outputs WHERE kind = %s",
                ("news_digest",),
            )
            last_runs["daily_analysis"] = self._max_timestamp(
                "SELECT max(created_at) AS last_run_at FROM llm_outputs WHERE kind = %s",
                ("daily_analysis",),
            )
        if self.relation_exists("finance_sync_batches"):
            last_runs["telegram_bot_sync"] = self._max_timestamp(
                "SELECT max(coalesce(finished_at, started_at)) AS last_run_at "
                "FROM finance_sync_batches WHERE source = %s",
                ("telegram",),
            )
        return last_runs

    def get_telegram_status(self) -> dict[str, Any]:
        """Telegram 7-day sync stats (0008), alert rules and last 10 alerts (0007)."""
        last_sync_at: datetime | None = None
        syncs_last_7d = 0
        messages_imported_last_7d = 0
        rules: list[dict[str, Any]] = []
        recent: list[dict[str, Any]] = []

        if self.relation_exists("finance_sync_batches"):
            with self._cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        max(coalesce(finished_at, started_at)) AS last_sync_at,
                        count(*) FILTER (WHERE started_at >= now() - interval '7 days') AS syncs_last_7d,
                        coalesce(
                            sum(applied_count) FILTER (WHERE started_at >= now() - interval '7 days'), 0
                        ) AS messages_imported_last_7d
                    FROM finance_sync_batches WHERE source = 'telegram'
                    """
                )
                row = cur.fetchone()
            if row:
                last_sync_at = row["last_sync_at"]
                syncs_last_7d = int(row["syncs_last_7d"])
                messages_imported_last_7d = int(row["messages_imported_last_7d"])

        if self.relation_exists("notification_rules"):
            with self._cursor() as cur:
                cur.execute(
                    "SELECT id, rule_type, is_active FROM notification_rules "
                    "WHERE channel = 'telegram' ORDER BY rule_type ASC, created_at ASC"
                )
                rules = cur.fetchall()

        if self.relation_exists("notifications"):
            with self._cursor() as cur:
                cur.execute(
                    "SELECT fired_at, rule_type, title, status FROM notifications "
                    "WHERE channel = 'telegram' ORDER BY fired_at DESC, id DESC LIMIT 50"
                )
                recent = cur.fetchall()

        return {
            "last_sync_at": last_sync_at,
            "syncs_last_7d": syncs_last_7d,
            "messages_imported_last_7d": messages_imported_last_7d,
            "notification_rules": rules,
            "recent_notifications": recent,
        }

    def set_telegram_notification_rule_enabled(
        self, rule_id: str, enabled: bool
    ) -> dict[str, Any] | None:
        """Update ``is_active`` for one Telegram notification rule; returns ``None`` if absent."""
        if not self.relation_exists("notification_rules"):
            return None
        with self._cursor() as cur:
            cur.execute(
                """
                UPDATE notification_rules
                SET is_active = %s, updated_at = now()
                WHERE id = %s AND channel = 'telegram'
                RETURNING id, rule_type, is_active
                """,
                (enabled, rule_id),
            )
            return cur.fetchone()
