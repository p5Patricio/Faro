"""Hourly news-ingestion + headline-sentiment job (`python -m ops.ingest_news`).

Reuses `FinnhubNewsProvider` (single instance so its built-in 1.05 s throttle
respects Finnhub's 60 calls/min free-tier ceiling across the whole universe)
and `NewsRepository.upsert_news_headlines` (idempotent on the natural key,
leaving existing `sentiment_score`/`sentiment_label` untouched).

After ingestion, scores still-unscored headlines (`sentiment_label IS NULL`)
newest-first via Gemini Decision 1 (`brain/llm/sentiment.py`), capped by
`--score-limit` (default 1,500) unless `--no-score` is set. Missing
`GEMINI_API_KEY` or an exhausted daily budget skips scoring gracefully without
failing ingestion; the weekly `ops/materialize_sentiment_batch.py` FinBERT job
remains as fallback for any rows still NULL.
"""

from __future__ import annotations

import argparse
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv

from brain.llm.client import BudgetExceeded, GeminiCallFailed, GeminiClient, GeminiNotConfigured
from brain.llm.config import GeminiConfig
from brain.llm.repository import LlmRepository
from brain.llm.sentiment import DEFAULT_DECISIONS_MODEL, score_headlines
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
DEFAULT_SCORE_LIMIT = 1500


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
        "upserted": 0,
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

    upserted = 0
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
                upserted += news_repository.upsert_news_headlines(asset["id"], headlines)
            except Exception as exc:  # noqa: BLE001
                errors.append({"ticker": ticker, "error": f"{type(exc).__name__}: {exc}"})

    return {
        "status": "ok" if not errors else "partial",
        "tickers": len(tickers),
        "upserted": upserted,
        "skipped": skipped,
        "errors": errors,
    }


def _resolve_decisions_model(client: Any) -> str:
    config = getattr(client, "config", None)
    spec_for_role = getattr(config, "spec_for_role", None)
    if callable(spec_for_role):
        try:
            return str(spec_for_role("decisions").model)
        except KeyError:
            pass
    return DEFAULT_DECISIONS_MODEL


def score_unscored_news(
    news_repository: NewsRepository,
    *,
    llm_client: GeminiClient | None = None,
    llm_repository: LlmRepository | None = None,
    score_limit: int = DEFAULT_SCORE_LIMIT,
    no_score: bool = False,
) -> dict[str, Any]:
    """Score newest-first NULL-sentiment headlines with Gemini Decision 1."""
    if no_score:
        return {"scoring": "skipped", "scoring_reason": "disabled via --no-score", "scored": 0}
    if score_limit <= 0:
        return {"scoring": "skipped", "scoring_reason": "score_limit <= 0", "scored": 0}

    active_client = llm_client
    if active_client is None:
        config = GeminiConfig.from_env()
        if not config.configured:
            return {
                "scoring": "skipped",
                "scoring_reason": "GEMINI_API_KEY is not configured",
                "scored": 0,
            }
        active_llm_repo = llm_repository
        if active_llm_repo is None:
            active_llm_repo = LlmRepository(
                pool=news_repository.pool,
                connection=news_repository.connection,
            )
        if not active_llm_repo.tables_exist():
            return {
                "scoring": "skipped",
                "scoring_reason": "migration 0019 not applied",
                "scored": 0,
            }
        active_client = GeminiClient(config=config, repository=active_llm_repo)
    else:
        cfg = getattr(active_client, "config", None)
        if cfg is not None and not getattr(cfg, "configured", True):
            return {
                "scoring": "skipped",
                "scoring_reason": "GEMINI_API_KEY is not configured",
                "scored": 0,
            }

    model = _resolve_decisions_model(active_client)
    rows = news_repository.get_unscored_headlines(limit=score_limit)
    if not rows:
        return {"scoring": "ok", "scored": 0, "scoring_model": model}

    scored_total = 0

    def _persist_chunk(chunk_updates: list[dict[str, Any]]) -> None:
        nonlocal scored_total
        scored_total += news_repository.update_sentiment_scores(chunk_updates)

    try:
        score_headlines(rows, active_client, model=model, on_chunk=_persist_chunk)
    except GeminiNotConfigured:
        return {
            "scoring": "skipped",
            "scoring_reason": "GEMINI_API_KEY is not configured",
            "scored": scored_total,
        }
    except BudgetExceeded as exc:
        return {
            "scoring": "partial" if scored_total > 0 else "skipped",
            "scoring_reason": f"budget_exhausted ({exc.used}/{exc.budget})",
            "scored": scored_total,
            "scoring_model": model,
        }
    except GeminiCallFailed as exc:
        return {
            "scoring": "partial" if scored_total > 0 else "skipped",
            "scoring_reason": f"gemini_error: {exc}",
            "scored": scored_total,
            "scoring_model": model,
        }

    return {"scoring": "ok", "scored": scored_total, "scoring_model": model}


def run_ingest_news(
    repository: LocalPostgresRepository,
    news_repository: NewsRepository,
    tickers: list[str],
    *,
    provider: Any | None = None,
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    today: date | None = None,
    llm_client: GeminiClient | None = None,
    llm_repository: LlmRepository | None = None,
    score_limit: int = DEFAULT_SCORE_LIMIT,
    no_score: bool = False,
) -> dict[str, Any]:
    """Run ingestion followed by graceful headline sentiment scoring."""
    summary = ingest_news(
        repository,
        news_repository,
        tickers,
        provider=provider,
        lookback_days=lookback_days,
        today=today,
    )
    scoring_summary = score_unscored_news(
        news_repository,
        llm_client=llm_client,
        llm_repository=llm_repository,
        score_limit=score_limit,
        no_score=no_score,
    )
    return {**summary, **scoring_summary}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--targets-file", default=DEFAULT_TARGETS_FILE)
    parser.add_argument("--lookback-days", type=int, default=DEFAULT_LOOKBACK_DAYS)
    parser.add_argument("--score-limit", type=int, default=DEFAULT_SCORE_LIMIT)
    parser.add_argument("--no-score", action="store_true", help="Skip Gemini headline sentiment scoring")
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
        summary = {
            **_skipped_summary(len(tickers), "FINNHUB_API_KEY is not configured"),
            "scoring": "skipped",
            "scoring_reason": "FINNHUB_API_KEY is not configured",
            "scored": 0,
        }
        _emit_summary(summary, args.out)
        return 0

    provider = FinnhubNewsProvider()
    with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
        repository = LocalPostgresRepository(connection=connection)
        news_repository = NewsRepository(connection=connection)
        llm_repository = LlmRepository(connection=connection)
        summary = run_ingest_news(
            repository,
            news_repository,
            tickers,
            provider=provider,
            lookback_days=args.lookback_days,
            llm_repository=llm_repository,
            score_limit=args.score_limit,
            no_score=args.no_score,
        )

    _emit_summary(summary, args.out)
    return 0


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
