"""Read-only queries of the company card: SEC facts, market value, closes and dividends."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from collector.simulator_repository import SimulatorRepository


class CompanyRepository(SimulatorRepository):
    def facts_since(
        self, tickers: list[str], concepts: tuple[str, ...], since: date
    ) -> dict[str, dict[str, list[Any]]]:
        """Every row filed on or after ``since``: {ticker: {concept: [row]}}."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT a.ticker, f.concept, f.period_end, f.fiscal_period, f.filed_date, f.value::text AS value "
                "FROM fundamental_facts f JOIN assets a ON a.id = f.asset_id "
                "WHERE a.ticker = ANY(%s) AND f.concept = ANY(%s) AND f.filed_date BETWEEN %s AND current_date "
                "AND f.value IS NOT NULL",
                (tickers, list(concepts), since),
            )
            out: dict[str, dict[str, list[Any]]] = {}
            for row in cur.fetchall():
                out.setdefault(row["ticker"], {}).setdefault(row["concept"], []).append(
                    {**row, "value": Decimal(row["value"])})
        return out

    def market_caps_since(self, tickers: list[str], since: date) -> dict[str, tuple[date, Decimal]]:
        """Latest (day, market value) per ticker, only when it was read on or after ``since``."""
        if not self.relation_exists("asset_market_caps"):
            return {}
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (a.ticker) a.ticker, (m.fetched_at AT TIME ZONE 'UTC')::date AS day, "
                "m.market_cap::text AS cap FROM asset_market_caps m JOIN assets a ON a.id = m.asset_id "
                "WHERE a.ticker = ANY(%s) AND m.fetched_at >= %s ORDER BY a.ticker, m.fetched_at DESC",
                (tickers, since),
            )
            return {row["ticker"]: (row["day"], Decimal(row["cap"])) for row in cur.fetchall()}
