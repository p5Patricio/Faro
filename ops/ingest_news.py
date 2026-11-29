"""Lightweight hourly news-ingestion job (`python -m ops.ingest_news`).

Reuses `FinnhubNewsProvider` (single instance so its built-in 1.05 s throttle
respects Finnhub's 60 calls/min free-tier ceiling across the whole universe)
and `NewsRepository.upsert_news_headlines` (idempotent on the natural key,
leaving existing `sentiment_score`/`sentiment_label` untouched).

Sentiment scoring is deliberately NOT run here: `brain/sentiment_factors.py`
only has the heavy FinBERT (`transformers`/`torch`, ~400 MB weights) scorer,
so new headlines are stored with `sentiment_score = NULL` for the weekly
`ops/materialize_sentiment_batch.py` job to score in bulk.
"""

from __future__ import annotations

import argparse
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv

from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository
from collector.news_repository import NewsRepository
from collector.providers.finnhub_news_provider import (
    FinnhubConfig,
    FinnhubConfigError,
    FinnhubNewsProvider,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TARGETS_FILE = "config/targets.core.json"
DEFAULT_LOOKBACK_DAYS = 3


def _resolve_targets_path(targets_file: str) -> Path:
    path = Path(targets_file)
    return path if path.is_absolute() else REPO_ROOT / path


def _load_tickers(targets_file: str) -> list[str]:
    raw = json.loads(_resolve_targets_path(targets_file).read_text(encoding="utf-8"))
    return [str(ticker).strip().upper() for ticker in raw if str(ticker).strip()]


def _skipped_summary(ticker_count: int, reason: str) -> dict[str, Any]:
    return {
        "status": "skipped",
        "reason": reason,
        "tickers": ticker_count,
        "inserted": 0,
        "skipped": ticker_count,
        "errors": [],
    }


def ingest_news(
    repository: LocalPostgresRepository,
    news_repository: NewsRepository,
    tickers: list[str],
    *,
    provider: Any | None = None,
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    today: date | None = None,
) -> dict[str, Any]:
    """Pull recent company news for `tickers` and upsert headlines idempotently."""
    active_provider = provider if provider is not None else FinnhubNewsProvider()
    if isinstance(active_provider, FinnhubNewsProvider) and active_provider.config is None:
        return _skipped_summary(len(tickers), "FINNHUB_API_KEY is not configured")

    end = today or datetime.now(tz=UTC).date()
    start = end - timedelta(days=lookback_days)

    inserted = 0
    skipped = 0
    errors: list[dict[str, str]] = []

    for raw_ticker in tickers:
        ticker = raw_ticker.strip().upper()
        if not ticker:
            continue
        try:
            asset = repository.get_asset(ticker)
        except ValueError:
            skipped += 1
            continue

        try:
            result = active_provider.fetch_company_news(ticker, start, end)
        except FinnhubConfigError:
            return _skipped_summary(len(tickers), "FINNHUB_API_KEY is not configured")
        except Exception as exc:  # noqa: BLE001 - one bad ticker must not abort the batch
            errors.append({"ticker": ticker, "error": f"{type(exc).__name__}: {exc}"})
            continue

        if not result.get("ok"):
            errors.append({"ticker": ticker, "error": str(result.get("reason") or "unknown")})
            continue

        headlines = result.get("headlines") or []
        if headlines:
            try:
                inserted += news_repository.upsert_news_headlines(asset["id"], headlines)
            except Exception as exc:  # noqa: BLE001
                errors.append({"ticker": ticker, "error": f"{type(exc).__name__}: {exc}"})

    return {
        "status": "ok" if not errors else "partial",
        "tickers": len(tickers),
        "inserted": inserted,
        "skipped": skipped,
        "errors": errors,
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--targets-file", default=DEFAULT_TARGETS_FILE)
    parser.add_argument("--lookback-days", type=int, default=DEFAULT_LOOKBACK_DAYS)
    parser.add_argument("--out", help="Optional JSON summary path")
    return parser.parse_args(argv)


def _emit_summary(summary: dict[str, Any], out: str | None) -> None:
    payload = json.dumps(summary, indent=2)
    if out:
        out_path = Path(out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload, encoding="utf-8")
    print(payload)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    tickers = _load_tickers(args.targets_file)

    if FinnhubConfig.from_env() is None:
        _emit_summary(_skipped_summary(len(tickers), "FINNHUB_API_KEY is not configured"), args.out)
        return 0

    provider = FinnhubNewsProvider()
    with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
        repository = LocalPostgresRepository(connection=connection)
        news_repository = NewsRepository(connection=connection)
        summary = ingest_news(
            repository,
            news_repository,
            tickers,
            provider=provider,
            lookback_days=args.lookback_days,
        )

    _emit_summary(summary, args.out)
    return 0


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
