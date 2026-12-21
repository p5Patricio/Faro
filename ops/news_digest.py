"""CLI for the periodic AI news digest (`python -m ops.news_digest`)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv

from brain.llm.client import GeminiCallFailed, GeminiClient
from brain.llm.config import GeminiConfig
from brain.llm.digest import (
    DEFAULT_FALLBACK_WINDOW_HOURS,
    DEFAULT_MAX_HEADLINES,
    DEFAULT_MIN_PRIMARY_HEADLINES,
    DEFAULT_PRIMARY_WINDOW_HOURS,
    DIGEST_PROMPT_VERSION,
    DIGEST_ROLE,
    generate_news_digest,
)
from brain.llm.repository import LlmRepository
from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--primary-hours", type=int, default=DEFAULT_PRIMARY_WINDOW_HOURS)
    parser.add_argument("--fallback-hours", type=int, default=DEFAULT_FALLBACK_WINDOW_HOURS)
    parser.add_argument("--min-primary-headlines", type=int, default=DEFAULT_MIN_PRIMARY_HEADLINES)
    parser.add_argument("--max-headlines", type=int, default=DEFAULT_MAX_HEADLINES)
    parser.add_argument("--out", help="Optional JSON summary path")
    return parser.parse_args(argv)


def _emit_summary(summary: dict[str, Any], out: str | None) -> None:
    payload = json.dumps(summary, ensure_ascii=False, indent=2)
    if out:
        out_path = Path(out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload, encoding="utf-8")
    print(payload)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    config = GeminiConfig.from_env()
    model = config.spec_for_role(DIGEST_ROLE).model

    if not config.configured:
        _emit_summary(
            {
                "status": "skipped",
                "reason": "GEMINI_API_KEY is not configured",
                "model": model,
                "prompt_version": DIGEST_PROMPT_VERSION,
                "headlines_count": 0,
                "output_id": None,
            },
            args.out,
        )
        return 0

    try:
        with psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True) as connection:
            repository = LocalPostgresRepository(connection=connection)
            llm_repo = LlmRepository(connection=connection)
            client = GeminiClient(config=config, repository=llm_repo)
            summary = generate_news_digest(
                repository,
                llm_repo,
                client,
                primary_hours=args.primary_hours,
                fallback_hours=args.fallback_hours,
                min_primary_headlines=args.min_primary_headlines,
                max_headlines=args.max_headlines,
            )
    except GeminiCallFailed as exc:
        _emit_summary(
            {
                "status": "error",
                "reason": str(exc),
                "model": model,
                "prompt_version": DIGEST_PROMPT_VERSION,
                "output_id": None,
            },
            args.out,
        )
        return 1

    _emit_summary(summary, args.out)
    return 0


if __name__ == "__main__":
    load_dotenv()
    raise SystemExit(main())
