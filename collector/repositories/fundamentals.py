"""Fundamentals repository mixin.

Owns SEC XBRL fundamental facts (point-in-time restatement history) and
analyst consensus snapshots.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

import pandas as pd
from psycopg import sql

from collector.providers.base import AnalystConsensus
from collector.repositories.base import _RepositoryBase, _where_clause

# SEC XBRL fact store (db/migrations/0006_fundamental_facts.sql). The natural key
# includes filed_date, so a restatement of an earlier period is a new row (INSERT
# branch) and re-ingesting an unchanged payload is a no-op UPDATE. See design
# decisions 2 (every key column NOT NULL -- the Postgres NULL-in-UNIQUE trap) and
# 3 (upsert, not insert).
FUNDAMENTAL_FACT_COLUMNS: tuple[str, ...] = (
    "asset_id",
    "taxonomy",
    "concept",
    "unit",
    "period_end",
    "fiscal_year",
    "fiscal_period",
    "filed_date",
    "accession",
    "value",
)
FUNDAMENTAL_FACT_KEY: tuple[str, ...] = (
    "asset_id",
    "taxonomy",
    "concept",
    "unit",
    "period_end",
    "fiscal_period",
    "filed_date",
)

# Analyst consensus history (db/migrations/0010_analyst_consensus.sql). Ratings
# and price targets drift every few days, so this is an append-only time series
# keyed by (asset_id, fetched_at) -- the same restatement philosophy as
# FUNDAMENTAL_FACT_KEY above: a new reading is a new row, never an overwrite of
# the last one.
ANALYST_CONSENSUS_COLUMNS: tuple[str, ...] = (
    "asset_id",
    "fetched_at",
    "source",
    "recommendation_key",
    "recommendation_mean",
    "analyst_count",
    "strong_buy",
    "buy",
    "hold",
    "sell",
    "strong_sell",
    "target_mean",
    "target_median",
    "target_high",
    "target_low",
)
ANALYST_CONSENSUS_KEY: tuple[str, ...] = ("asset_id", "fetched_at")


class FundamentalsMixin(_RepositoryBase):
    # -- Fundamental facts -------------------------------------------------

    def upsert_fundamental_facts(
        self,
        rows: list[dict[str, Any]],
        batch_size: int = 500,
    ) -> int:
        """Persist SEC XBRL facts keyed by ``FUNDAMENTAL_FACT_KEY``.

        The conflict target is the full 7-column natural key, which includes
        ``filed_date``: a restatement (a later filing revising an earlier
        ``period_end``) carries a new key and takes the INSERT branch, so the
        earlier row is never mutated. Re-ingesting an unchanged payload hits
        ON CONFLICT and rewrites the non-key columns (``fiscal_year``,
        ``accession``, ``value``) to identical values -- a no-op. The
        point-in-time guarantee is enforced by the key, not by this method.
        """
        if not rows:
            return 0

        expected = set(FUNDAMENTAL_FACT_COLUMNS)
        prepared: list[dict[str, Any]] = []
        for row in rows:
            missing = expected - row.keys()
            if missing:
                raise ValueError(
                    f"fundamental fact row missing columns: {sorted(missing)}"
                )
            prepared.append({column: row[column] for column in FUNDAMENTAL_FACT_COLUMNS})

        upserted = 0
        for start in range(0, len(prepared), batch_size):
            chunk = prepared[start : start + batch_size]
            upserted += self._upsert_batch(
                "fundamental_facts", chunk, FUNDAMENTAL_FACT_KEY
            )
        return upserted

    def get_fundamental_facts(
        self,
        asset_id: str,
        *,
        concepts: list[str] | None = None,
        as_of_filed_date: str | date | None = None,
    ) -> pd.DataFrame:
        """Point-in-time fact read for one asset.

        ``as_of_filed_date`` is applied in SQL (``filed_date <= %s``) so
        ``fundamental_facts_asof_idx`` serves the cutoff and a multi-year
        backtest never pulls future filings into memory. Always returns a
        *typed* empty frame carrying the nine declared columns -- never a
        column-less frame -- because the factor layer indexes columns
        unconditionally and every crypto asset (no CIK) reaches here empty.
        """
        columns = [
            "taxonomy",
            "concept",
            "unit",
            "period_end",
            "fiscal_year",
            "fiscal_period",
            "filed_date",
            "accession",
            "value",
        ]
        conditions: list[sql.Composable] = [sql.SQL("asset_id = %s")]
        params: list[Any] = [asset_id]
        if concepts is not None:
            conditions.append(sql.SQL("concept = ANY(%s)"))
            params.append(list(concepts))
        if as_of_filed_date is not None:
            conditions.append(sql.SQL("filed_date <= %s::date"))
            params.append(as_of_filed_date)
        query = sql.SQL(
            "SELECT taxonomy, concept, unit, period_end, fiscal_year, fiscal_period, "
            "filed_date, accession, value FROM fundamental_facts{where} "
            "ORDER BY concept ASC, period_end ASC, filed_date ASC"
        ).format(where=_where_clause(conditions))

        with self._cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()

        if not rows:
            return pd.DataFrame(columns=columns)
        return pd.DataFrame(rows, columns=columns)

    # -- Analyst consensus -------------------------------------------------

    def upsert_analyst_consensus_snapshot(
        self,
        asset_id: str,
        consensus: AnalystConsensus,
        fetched_at: datetime | None = None,
    ) -> int:
        """Persist one analyst-consensus reading as a new history row.

        Keyed by ``(asset_id, fetched_at)`` (``ANALYST_CONSENSUS_KEY``): a later
        reading is a new row, never an update of the last one -- the same
        restatement philosophy ``upsert_fundamental_facts`` documents. Re-submitting
        the same ``(asset_id, fetched_at)`` pair (e.g. a retried ingestion step)
        hits ON CONFLICT and rewrites the non-key columns to identical values --
        a no-op.
        """
        row = {
            "asset_id": asset_id,
            "fetched_at": fetched_at or datetime.now(tz=UTC),
            "source": consensus.source,
            "recommendation_key": consensus.recommendation_key,
            "recommendation_mean": consensus.recommendation_mean,
            "analyst_count": consensus.analyst_count,
            "strong_buy": consensus.strong_buy,
            "buy": consensus.buy,
            "hold": consensus.hold,
            "sell": consensus.sell,
            "strong_sell": consensus.strong_sell,
            "target_mean": consensus.target_mean,
            "target_median": consensus.target_median,
            "target_high": consensus.target_high,
            "target_low": consensus.target_low,
        }
        return self._upsert_batch(
            "analyst_consensus_snapshots", [row], ANALYST_CONSENSUS_KEY
        )

    def get_latest_analyst_consensus(self, asset_id: str) -> dict[str, Any] | None:
        """Most recent analyst-consensus snapshot for one asset, or ``None``.

        Uses ``analyst_consensus_snapshots_latest_idx`` (``asset_id, fetched_at
        desc``) so this always serves the newest row without sorting the full
        history.
        """
        query = (
            "SELECT source, recommendation_key, recommendation_mean, analyst_count, "
            "strong_buy, buy, hold, sell, strong_sell, target_mean, target_median, "
            "target_high, target_low, fetched_at FROM analyst_consensus_snapshots "
            "WHERE asset_id = %s ORDER BY fetched_at DESC LIMIT 1"
        )
        with self._cursor() as cur:
            cur.execute(query, (asset_id,))
            return cur.fetchone()
