"""Repository for ``sim_portfolios`` / ``sim_trades``
(``db/migrations/0022_simulator.sql``) plus the prices, facts and dividends the
simulator reads. Quantities and closes come back as ``Decimal``.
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

    def latest_facts(self, concepts: tuple[str, ...], annual_only: tuple[str, ...]) -> dict[str, dict[str, Any]]:
        """Latest filed value per ticker and concept (annual rows only for
        ``annual_only``), filed on or before today: {ticker: {concept: row}}."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (a.ticker, f.concept) a.ticker, f.concept, f.value::text AS value, "
                "f.period_end, f.filed_date FROM fundamental_facts f JOIN assets a ON a.id = f.asset_id "
                "WHERE f.concept = ANY(%s) AND f.filed_date <= current_date "
                "AND (f.concept <> ALL(%s) OR f.fiscal_period = 'FY') "
                "ORDER BY a.ticker, f.concept, f.period_end DESC, f.filed_date DESC",
                (list(concepts), list(annual_only)),
            )
            out: dict[str, dict[str, Any]] = {}
            for row in cur.fetchall():
                out.setdefault(row["ticker"], {})[row["concept"]] = {**row, "value": Decimal(row["value"])}
        return out

    def latest_closes(self, tickers: list[str]) -> dict[str, tuple[date, Decimal]]:
        """Most recent (UTC trading date, close) per ticker."""
        if not tickers:
            return {}
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (a.ticker) a.ticker, (p.timestamp AT TIME ZONE 'UTC')::date AS day, "
                "p.close::text AS close FROM prices p JOIN assets a ON a.id = p.asset_id "
                "WHERE a.ticker = ANY(%s) AND p.close IS NOT NULL ORDER BY a.ticker, p.timestamp DESC",
                (tickers,),
            )
            return {row["ticker"]: (row["day"], Decimal(row["close"])) for row in cur.fetchall()}

    def trailing_dividends(self, tickers: list[str], since: date) -> dict[str, Decimal] | None:
        """Per-share dividends with ex-date on/after ``since``, summed per ticker (newest
        amount per ex-date). ``None`` when migration 0023 is not applied yet."""
        if not self.relation_exists("asset_dividends"):
            return None
        if not tickers:
            return {}
        with self._cursor() as cur:
            cur.execute(
                "SELECT ticker, sum(amount)::text AS total FROM ("
                " SELECT DISTINCT ON (d.asset_id, d.ex_date) a.ticker, d.amount FROM asset_dividends d"
                " JOIN assets a ON a.id = d.asset_id WHERE a.ticker = ANY(%s) AND d.ex_date >= %s"
                " ORDER BY d.asset_id, d.ex_date, d.fetched_at DESC) latest GROUP BY ticker",
                (tickers, since),
            )
            return {row["ticker"]: Decimal(row["total"]) for row in cur.fetchall()}

    def dividend_history(self, tickers: list[str]) -> dict[str, list[tuple[date, Decimal]]]:
        """(ex_date, amount per share) ascending per ticker, newest amount per ex-date.
        Empty when migration 0023 is not applied yet."""
        if not tickers or not self.relation_exists("asset_dividends"):
            return {}
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (a.ticker, d.ex_date) a.ticker, d.ex_date, d.amount::text AS amount "
                "FROM asset_dividends d JOIN assets a ON a.id = d.asset_id WHERE a.ticker = ANY(%s) "
                "ORDER BY a.ticker, d.ex_date, d.fetched_at DESC",
                (tickers,),
            )
            out: dict[str, list[tuple[date, Decimal]]] = {}
            for row in cur.fetchall():
                out.setdefault(row["ticker"], []).append((row["ex_date"], Decimal(row["amount"])))
            return out

    def live_signals(self, tickers: list[str]) -> dict[str, list[tuple[date, str]]]:
        """Ascending (UTC bar date, action) per ticker: the last prediction stored for each
        bar, leaving out those written over a week later (a backfill already knew the future)."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (a.ticker, day) a.ticker, (p.timestamp AT TIME ZONE 'UTC')::date AS day, "
                "p.action FROM predictions p JOIN assets a ON a.id = p.asset_id "
                "WHERE a.ticker = ANY(%s) AND p.created_at <= p.timestamp + interval '7 days' "
                "ORDER BY a.ticker, day, p.created_at DESC",
                (tickers,),
            )
            out: dict[str, list[tuple[date, str]]] = {}
            for row in cur.fetchall():
                out.setdefault(row["ticker"], []).append((row["day"], row["action"]))
            return out
