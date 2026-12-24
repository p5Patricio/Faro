"""Batch headline sentiment scoring using Gemini Decision 2.

Public headlines only (spec S2/S3). Uses ``GeminiClient.decide`` against
``gemini-decision-2`` with 3-way choice criteria (``negative``, ``neutral``,
``positive``) and computes a continuous polarity score in ``[-1, 1]``:

    ``sentiment_score = P(positive) - P(negative)``

Rate-limit & request-size budget (Google AI Studio free tier for
``gemini-decision-2``: 200 RPM, 50,000 TPM, 10,000 RPD, 262,144 input tokens /
1,000 questions per request):
    - Per-request cap: ``<= 400`` questions and ``<= 22,000`` estimated tokens, so
      two requests fit in one minute. The estimate is ``ceil(words * 1.6) + 115``
      per headline, measured on 2026-12-24 (5,541 tokens for 40 headlines). The
      earlier guess of 45 let one request of 400 headlines use 56,000 tokens,
      above the per-minute limit by itself.
    - Rolling-minute TPM pacer: keeps estimated tokens across any 60-second
      window at or below ``45,000``, sleeping between chunks when needed.
    - RPM and RPD are enforced inside ``GeminiClient.decide``, which also
      records the scorer model (``gemini-decision-2``) in ``llm_calls``
      (``news_headlines`` has no dedicated scorer column in migration 0011).

ML feature note (``sentiment_v1``):
    ``brain/sentiment_factors.py`` (FinBERT) collapses 3-class softmax scores to
    ``+confidence`` (Positive), ``-confidence`` (Negative), or ``0.0``
    (Neutral). Gemini Decision 2's ``P(positive) - P(negative)`` uses the same
    ``[-1, 1]`` range, but can be non-zero even when ``choice`` is ``"neutral"``
    (e.g. ``P(pos)=0.25, P(neg)=0.10 -> +0.15``). Both paths share
    ``news_headlines`` with fill-only-NULL semantics; ``sentiment_v1`` feature
    definitions are untouched.
"""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import pandas as pd

DEFAULT_DECISIONS_MODEL = "gemini-decision-2"
SENTIMENT_CALL_KIND = "headline_sentiment"

MAX_QUESTIONS_PER_REQUEST = 400
MAX_ESTIMATED_TOKENS_PER_REQUEST = 22_000
MAX_ESTIMATED_TOKENS_PER_MINUTE = 45_000
TOKENS_PER_WORD_ESTIMATE = 1.6
TOKENS_PER_QUESTION_OVERHEAD = 115
ROLLING_WINDOW_SECONDS = 60.0

VALID_SENTIMENT_LABELS = frozenset({"negative", "neutral", "positive"})

_CRITERIA: dict[str, str] = {
    "negative": "Negative or bearish market impact for the mentioned company or market.",
    "neutral": "Neutral, informational, or unclear market impact for the mentioned company or market.",
    "positive": "Positive or bullish market impact for the mentioned company or market.",
}


@dataclass(frozen=True)
class HeadlineRow:
    """Normalized unscored headline record passed to ``score_headlines``."""

    id: int
    ticker: str | None
    headline: str


def _normalize_rows(rows: Any) -> list[HeadlineRow]:
    if rows is None:
        return []
    if isinstance(rows, pd.DataFrame):
        if rows.empty:
            return []
        items: Iterable[Any] = rows.to_dict("records")
    else:
        items = rows

    normalized: list[HeadlineRow] = []
    seen_ids: set[int] = set()
    for item in items:
        if isinstance(item, HeadlineRow):
            row = item
        elif isinstance(item, Mapping):
            raw_ticker = item.get("ticker")
            row = HeadlineRow(
                id=int(item["id"]),
                ticker=str(raw_ticker).strip().upper() if raw_ticker else None,
                headline=str(item["headline"]).strip(),
            )
        elif isinstance(item, tuple) and len(item) == 3:
            raw_id, raw_ticker, raw_headline = item
            row = HeadlineRow(
                id=int(raw_id),
                ticker=str(raw_ticker).strip().upper() if raw_ticker else None,
                headline=str(raw_headline).strip(),
            )
        else:
            raw_ticker = getattr(item, "ticker", None)
            row = HeadlineRow(
                id=int(item.id),
                ticker=str(raw_ticker).strip().upper() if raw_ticker else None,
                headline=str(item.headline).strip(),
            )
        if not row.headline or row.id in seen_ids:
            continue
        seen_ids.add(row.id)
        normalized.append(row)
    return normalized


def format_headline_line(row: HeadlineRow) -> str:
    """Format one headline line as ``[h<ID>] (<TICKER>) <headline>``."""
    if row.ticker:
        return f"[h{row.id}] ({row.ticker}) {row.headline}"
    return f"[h{row.id}] {row.headline}"


def estimate_headline_tokens(row: HeadlineRow) -> int:
    """Estimate input + question tokens for one headline (~1.6/word + 115)."""
    line = format_headline_line(row)
    word_count = len(line.split())
    return math.ceil(word_count * TOKENS_PER_WORD_ESTIMATE) + TOKENS_PER_QUESTION_OVERHEAD


def chunk_headlines(
    rows: Sequence[HeadlineRow],
    *,
    max_questions: int = MAX_QUESTIONS_PER_REQUEST,
    max_tokens: int = MAX_ESTIMATED_TOKENS_PER_REQUEST,
) -> list[list[HeadlineRow]]:
    """Partition ``rows`` into chunks within question and token limits."""
    if max_questions <= 0:
        raise ValueError("max_questions must be positive")
    if max_tokens <= 0:
        raise ValueError("max_tokens must be positive")
    if not rows:
        return []

    chunks: list[list[HeadlineRow]] = []
    current_chunk: list[HeadlineRow] = []
    current_tokens = 0

    for row in rows:
        row_tokens = estimate_headline_tokens(row)
        would_exceed_questions = len(current_chunk) >= max_questions
        would_exceed_tokens = bool(current_chunk) and (current_tokens + row_tokens > max_tokens)
        if would_exceed_questions or would_exceed_tokens:
            chunks.append(current_chunk)
            current_chunk = []
            current_tokens = 0
        current_chunk.append(row)
        current_tokens += row_tokens

    if current_chunk:
        chunks.append(current_chunk)
    return chunks


def _read_attr_or_key(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, Mapping):
        return obj.get(name, default)
    return getattr(obj, name, default)


def parse_decision_answer(answer: Any) -> tuple[str, float]:
    """Extract ``(sentiment_label, sentiment_score)`` from a Decision answer.

    ``sentiment_score = P(positive) - P(negative)``, clamped to ``[-1.0, 1.0]``.
    Falls back to ``choice`` + ``confidence`` if ``probabilities`` is absent.
    """
    raw_choice = _read_attr_or_key(answer, "choice")
    choice = str(raw_choice).strip().lower() if raw_choice is not None else ""

    raw_probs = _read_attr_or_key(answer, "probabilities")
    probs: dict[str, float] = {}
    if isinstance(raw_probs, Mapping):
        for key, value in raw_probs.items():
            if value is not None:
                probs[str(key).strip().lower()] = float(value)

    if "positive" in probs or "negative" in probs:
        score = float(probs.get("positive", 0.0)) - float(probs.get("negative", 0.0))
        score = max(-1.0, min(1.0, score))
    else:
        raw_conf = _read_attr_or_key(answer, "confidence")
        confidence = float(raw_conf) if raw_conf is not None else 1.0
        confidence = max(0.0, min(1.0, confidence))
        if choice == "positive":
            score = confidence
        elif choice == "negative":
            score = -confidence
        else:
            score = 0.0

    if choice in VALID_SENTIMENT_LABELS:
        label = choice
    elif probs and any(k in probs for k in VALID_SENTIMENT_LABELS):
        label = max(
            (k for k in VALID_SENTIMENT_LABELS if k in probs),
            key=lambda k: probs[k],
        )
    elif score > 0.05:
        label = "positive"
    elif score < -0.05:
        label = "negative"
    else:
        label = "neutral"

    return label, score


def _resolve_model(client: Any, model: str | None) -> str:
    if model is not None:
        return model
    config = getattr(client, "config", None)
    spec_for_role = getattr(config, "spec_for_role", None)
    if callable(spec_for_role):
        try:
            return str(spec_for_role("decisions").model)
        except KeyError:
            pass
    return DEFAULT_DECISIONS_MODEL


class _RollingTokenPacer:
    """Keep estimated tokens across any 60-second window under ``max_tokens``."""

    def __init__(
        self,
        max_tokens_per_minute: int,
        *,
        clock: Callable[[], float],
        sleeper: Callable[[float], None],
    ) -> None:
        self.max_tokens_per_minute = max_tokens_per_minute
        self._clock = clock
        self._sleeper = sleeper
        self._window: deque[tuple[float, int]] = deque()
        self._used_tokens = 0

    def acquire(self, tokens: int) -> None:
        if self.max_tokens_per_minute <= 0:
            return
        now = self._clock()
        self._evict_expired(now)
        while self._window and (self._used_tokens + tokens) > self.max_tokens_per_minute:
            oldest_ts, oldest_tokens = self._window[0]
            wait_seconds = (oldest_ts + ROLLING_WINDOW_SECONDS) - now
            if wait_seconds > 0:
                self._sleeper(wait_seconds)
            after = self._clock()
            if after <= now:
                self._window.popleft()
                self._used_tokens -= oldest_tokens
                continue
            now = after
            self._evict_expired(now)
        self._window.append((now, tokens))
        self._used_tokens += tokens

    def _evict_expired(self, now: float) -> None:
        while self._window and (now - self._window[0][0]) >= ROLLING_WINDOW_SECONDS:
            _, evicted = self._window.popleft()
            self._used_tokens -= evicted


def _build_chunk_payload(chunk: Sequence[HeadlineRow]) -> tuple[str, dict[str, dict[str, Any]], int]:
    lines = [format_headline_line(row) for row in chunk]
    questions = {
        f"h{row.id}_sentiment": {
            "type": "choice",
            "instructions": (
                f"Market sentiment of headline [h{row.id}] for the company or market it mentions."
            ),
            "criteria": _CRITERIA,
        }
        for row in chunk
    }
    estimated_tokens = sum(estimate_headline_tokens(row) for row in chunk)
    return "\n".join(lines), questions, estimated_tokens


def score_headlines(
    rows: Any,
    client: Any,
    *,
    model: str | None = None,
    max_questions_per_request: int = MAX_QUESTIONS_PER_REQUEST,
    max_tokens_per_request: int = MAX_ESTIMATED_TOKENS_PER_REQUEST,
    max_tokens_per_minute: int = MAX_ESTIMATED_TOKENS_PER_MINUTE,
    clock: Callable[[], float] | None = None,
    sleeper: Callable[[float], None] | None = None,
    on_chunk: Callable[[list[dict[str, Any]]], Any] | None = None,
) -> list[dict[str, Any]]:
    """Score unscored headlines ``(id, ticker, headline)`` via Gemini Decision 2.

    Returns a list of ``{"id": int, "sentiment_score": float, "sentiment_label": str}``
    dicts ready for ``NewsRepository.update_sentiment_scores``.
    """
    normalized = _normalize_rows(rows)
    if not normalized:
        return []

    resolved_model = _resolve_model(client, model)
    active_clock = clock or getattr(client, "_clock", None) or time.monotonic
    active_sleeper = sleeper or getattr(client, "_sleeper", None) or time.sleep
    pacer = _RollingTokenPacer(
        max_tokens_per_minute,
        clock=active_clock,
        sleeper=active_sleeper,
    )

    chunks = chunk_headlines(
        normalized,
        max_questions=max_questions_per_request,
        max_tokens=max_tokens_per_request,
    )

    results: list[dict[str, Any]] = []
    for chunk in chunks:
        input_text, questions, estimated_tokens = _build_chunk_payload(chunk)
        pacer.acquire(estimated_tokens)
        answers = client.decide(resolved_model, input_text, questions, SENTIMENT_CALL_KIND)
        if not isinstance(answers, Mapping):
            answers = {}

        chunk_updates: list[dict[str, Any]] = []
        for row in chunk:
            q_key = f"h{row.id}_sentiment"
            answer = answers.get(q_key)
            if answer is None:
                continue
            label, score = parse_decision_answer(answer)
            chunk_updates.append(
                {
                    "id": row.id,
                    "sentiment_score": score,
                    "sentiment_label": label,
                }
            )

        if chunk_updates:
            if on_chunk is not None:
                on_chunk(chunk_updates)
            results.extend(chunk_updates)

    return results
