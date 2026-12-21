"""CLI for the daily public-data AI market analysis (`python -m ops.daily_analysis`)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv

from brain.llm.client import GeminiCallFailed, GeminiClient
from brain.llm.config import GeminiConfig
from brain.llm.daily_analysis import (
    DAILY_ANALYSIS_PROMPT_VERSION,
    DAILY_ANALYSIS_ROLE,
    DEFAULT_SIGNALS_LIMIT,
    generate_daily_analysis,
)
from brain.llm.repository import LlmRepository
from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--signals-limit", type=int, default=DEFAULT_SIGNALS_LIMIT)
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
    model = config.spec_for_role(DAILY_ANALYSIS_ROLE).model

    if not config.configured:
        _emit_summary(
            {
                "status": "skipped",
                "reason": "GEMINI_API_KEY is not configured",
                "model": model,
                "prompt_version": DAILY_ANALYSIS_PROMPT_VERSION,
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
            summary = generate_daily_analysis(
                repository,
                llm_repo,
                client,
                signals_limit=args.signals_limit,
            )
    except GeminiCallFailed as exc:
        _emit_summary(
            {
                "status": "error",
                "reason": str(exc),
                "model": model,
                "prompt_version": DAILY_ANALYSIS_PROMPT_VERSION,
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
