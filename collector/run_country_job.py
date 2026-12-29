"""Store the IMF figures of each country in ``country_indicators``.

Usage::

    .venv/bin/python -m collector.run_country_job [--out reports/country_job.json]

Runs with the weekly cycle but downloads a figure only when the IMF publishes a new
edition (twice a year). Each figure is isolated: one that fails is listed under ``errors``
and tried again the next week. Without migration 0027 it reports ``skipped`` and exits 0;
without a database it reports ``failed`` and exits 1.
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import psycopg

from collector.country_catalog import COUNTRIES, INDICATORS
from collector.country_repository import CountryRepository
from collector.local_repository import LocalPostgresConfig
from collector.providers.imf_provider import ImfFetch, editions, fetch_imf, yearly_values

logger = logging.getLogger("faro.countries")

YEARS_BACK = 10
MIGRATION_HINT = "apply db/migrations/0027_country_indicators.sql (.venv/bin/python -m db.migrate)"


def _failure(reason: str) -> dict[str, Any]:
    logger.error("country job failed: %s", reason)
    return {"status": "failed", "reason": reason, "failed": 1, "stored": 0, "errors": []}


def run_country_job(
    repository: CountryRepository, *, today: date | None = None, fetch: ImfFetch = fetch_imf
) -> dict[str, Any]:
    today = today or datetime.now(tz=UTC).date()
    try:
        if not repository.tables_exist():
            logger.warning("country job skipped: %s", MIGRATION_HINT)
            return {"status": "skipped", "reason": f"country_indicators is missing; {MIGRATION_HINT}",
                    "stored": 0, "errors": []}
        known = repository.stored_editions()
    except RuntimeError as error:
        return _failure(f"database error: {error}")

    report: dict[str, Any] = {"status": "ok", "stored": 0, "errors": []}
    try:
        published = editions(fetch)
    except Exception as error:  # the IMF being down is not a failure of the weekly cycle
        report["errors"].append({"item": "indicators", "reason": f"{type(error).__name__}: {error}"})
        return report
    codes = [country.code for country in COUNTRIES]
    for indicator in INDICATORS:
        edition = published.get(indicator)
        if edition and (indicator, edition) in known:
            continue
        try:
            if not edition:
                raise ValueError("the IMF no longer lists this figure")
            rows = yearly_values(indicator, codes, today.year - YEARS_BACK, today.year, fetch)
            if not rows:
                raise ValueError("no values for these countries")
            report["stored"] += repository.insert_values(indicator, edition, rows)
        except Exception as error:  # isolation boundary: one figure must not stop the others
            logger.warning("country figure %s failed: %s: %s", indicator, type(error).__name__, error)
            report["errors"].append({"item": indicator, "reason": f"{type(error).__name__}: {error}"})
    return report


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Store the IMF yearly figures of each country")
    parser.add_argument("--out", help="Optional JSON report path (the report is always printed too)")
    args = parser.parse_args(argv)
    try:
        with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
            report = run_country_job(CountryRepository(connection=connection))
    except (psycopg.Error, RuntimeError) as error:  # unreachable database or no DSN configured
        report = _failure(f"database unavailable: {type(error).__name__}")
    text = json.dumps(report, indent=2, default=str)
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
    print(text)
    return 1 if report["status"] == "failed" else 0


if __name__ == "__main__":
    raise SystemExit(main())
