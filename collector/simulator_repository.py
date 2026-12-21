"""Repository for ``sim_portfolios`` / ``sim_trades``
(``db/migrations/0022_simulator.sql``) plus the daily closes the simulator
reads from ``prices``. Quantities and closes come back as ``Decimal``.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from collector.local_repository import LocalPostgresRepository

SIM_TABLES: tuple[str, ...] = ("sim_portfolios", "sim_trades")

_TRADE_COLUMNS = "id, portfolio_id, ticker, side, trade_date, quantity::text AS quantity, fee_cents, created_at"


def _trade(row: dict[str, Any]) -> dict[str, Any]:
    row["quantity"] = Decimal(row["quantity"])
    return row


class SimulatorRepository(LocalPostgresRepository):
    def tables_exist(self) -> bool:
        return all(self.relation_exists(table) for table in SIM_TABLES)

    def list_portfolios(self) -> list[dict[str, Any]]:
        with self._cursor() as cur:
            cur.execute("SELECT * FROM sim_portfolios ORDER BY created_at, name")
            return cur.fetchall()

    def get_portfolio(self, portfolio_id: str) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute("SELECT * FROM sim_portfolios WHERE id = %s", (portfolio_id,))
            return cur.fetchone()

    def create_portfolio(self, name: str, notes: str | None) -> dict[str, Any] | None:
        """None when the name is already taken."""
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO sim_portfolios (name, notes) VALUES (%s, %s) "
                "ON CONFLICT (name) DO NOTHING RETURNING *",
                (name, notes),
            )
            return cur.fetchone()

    def delete_portfolio(self, portfolio_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute("DELETE FROM sim_portfolios WHERE id = %s RETURNING id", (portfolio_id,))
            return cur.fetchone() is not None

    def get_trades(self, portfolio_id: str) -> list[dict[str, Any]]:
        with self._cursor() as cur:
            cur.execute(
                f"SELECT {_TRADE_COLUMNS} FROM sim_trades WHERE portfolio_id = %s "
                "ORDER BY trade_date, created_at, id",
                (portfolio_id,),
            )
            return [_trade(row) for row in cur.fetchall()]

    def add_trade(self, row: dict[str, Any]) -> dict[str, Any]:
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO sim_trades (portfolio_id, ticker, side, trade_date, quantity, fee_cents) "
                f"VALUES (%s, %s, %s, %s, %s, %s) RETURNING {_TRADE_COLUMNS}",
                (row["portfolio_id"], row["ticker"], row["side"], row["trade_date"], row["quantity"],
                 row["fee_cents"]),
            )
            return _trade(self._require_row(cur, "sim_trades insert"))

    def delete_trade(self, portfolio_id: str, trade_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute(
                "DELETE FROM sim_trades WHERE id = %s AND portfolio_id = %s RETURNING id",
                (trade_id, portfolio_id),
            )
            return cur.fetchone() is not None

    def daily_closes(self, tickers: list[str]) -> dict[str, list[tuple[date, Decimal]]]:
        """Ascending (UTC trading date, close) pairs per ticker; daily bars are
        stored at 00:00 UTC of their trading day."""
        series: dict[str, list[tuple[date, Decimal]]] = {ticker: [] for ticker in tickers}
        if not tickers:
            return series
        with self._cursor() as cur:
            cur.execute(
                "SELECT a.ticker, (p.timestamp AT TIME ZONE 'UTC')::date AS day, p.close::text AS close "
                "FROM prices p JOIN assets a ON a.id = p.asset_id "
                "WHERE a.ticker = ANY(%s) AND p.close IS NOT NULL ORDER BY a.ticker, p.timestamp",
                (tickers,),
            )
            for row in cur.fetchall():
                series[row["ticker"]].append((row["day"], Decimal(row["close"])))
        return series
