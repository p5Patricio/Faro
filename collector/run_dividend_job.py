"""Store the cash dividend / distribution history of every stock, ETF and FIBRA
in ``asset_dividends``.

Usage::

    .venv/bin/python -m collector.run_dividend_job [--out reports/dividend_job.json]

Each ticker's full history comes from yfinance (``Ticker.dividends``, per share,
keyed by ex-dividend date) and is appended without touching stored rows, so
re-running is a no-op. The currency follows the listing: ``.MX`` is MXN, ``.TO``
is CAD, everything else USD. Only assets the price job already created are
processed. Every ticker is isolated: a failing one is listed under ``errors``
(the contract in ``ops/job_report.py``) and never counted in ``failed``. If the
table is missing (``db/migrations/0023_asset_dividends.sql`` not applied) the job
reports ``"status": "skipped"`` and exits 0; an unreachable database reports
``"status": "failed"`` and exits 1.
"""

from __future__ import annotations

import argparse
import json
import logging
from collections.abc import Callable
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

import psycopg
import yfinance as yf

from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository

logger = logging.getLogger("faro.dividends")

SOURCE = "yfinance"
MIGRATION_HINT = "apply db/migrations/0023_asset_dividends.sql (.venv/bin/python -m db.migrate)"
DIVIDEND_CLASSES = frozenset({"stock", "stock_mx", "stock_ca", "etf", "fibra"})

TickerFactory = Callable[[str], Any]


def listing_currency(ticker: str) -> str:
    upper = ticker.upper()
    if upper.endswith(".MX"):
        return "MXN"
    if upper.endswith(".TO"):
        return "CAD"
    return "USD"


def fetch_dividends(ticker: str, ticker_factory: TickerFactory = yf.Ticker) -> list[tuple[date, Decimal]]:
    """(ex-dividend date in the exchange's own calendar, amount per share), positive amounts only."""
    series = ticker_factory(ticker).dividends
    rows: list[tuple[date, Decimal]] = []
    for stamp, value in series.items():
        try:
            amount = Decimal(str(value))
        except InvalidOperation:
            continue
        if amount.is_finite() and amount > 0:
            rows.append((stamp.date(), amount))
    return rows


def _skipped(reason: str) -> dict[str, Any]:
    logger.warning("dividend job skipped: %s", reason)
    return {"status": "skipped", "reason": reason, "stored": 0, "tickers": 0, "errors": []}


def _database_failure(reason: str) -> dict[str, Any]:
    logger.error("dividend job failed: %s", reason)
    return {"status": "failed", "reason": reason, "failed": 1, "stored": 0, "tickers": 0, "errors": []}


def run_dividend_job(
    repository: LocalPostgresRepository, *, ticker_factory: TickerFactory = yf.Ticker
) -> dict[str, Any]:
    try:
        if not repository.relation_exists("asset_dividends"):
            return _skipped(f"asset_dividends table is missing; {MIGRATION_HINT}")
        assets = [asset for asset in repository.get_assets() if asset.get("asset_class") in DIVIDEND_CLASSES]
    except RuntimeError as error:
        return _database_failure(f"database error: {error}")

    report: dict[str, Any] = {"status": "ok", "stored": 0, "tickers": 0, "errors": []}
    for asset in assets:
        ticker = str(asset["ticker"]).upper()
        try:
            rows = fetch_dividends(ticker, ticker_factory)
            report["stored"] += repository.insert_dividends(asset["id"], rows, listing_currency(ticker), SOURCE)
            report["tickers"] += 1
        except Exception as error:  # isolation boundary: one ticker must not stop the others
            logger.warning("dividends for %s failed: %s: %s", ticker, type(error).__name__, error)
            report["errors"].append({"item": ticker, "reason": f"{type(error).__name__}: {error}"})
    return report


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Store dividend history for stocks, ETFs and FIBRAs")
    parser.add_argument("--out", help="Optional JSON report path (the report is always printed too)")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    args = parse_args(argv)
    try:
        with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
            report = run_dividend_job(LocalPostgresRepository(connection=connection))
    except (psycopg.Error, RuntimeError) as error:  # unreachable database or no DSN configured
        report = _database_failure(f"database unavailable: {type(error).__name__}")

    text = json.dumps(report, indent=2, default=str)
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
    print(text)
    return 1 if report["status"] == "failed" else 0


if __name__ == "__main__":
    raise SystemExit(main())
