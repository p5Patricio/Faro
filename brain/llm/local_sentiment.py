"""Headline sentiment with the local AI, for when Gemini has no requests left.

On 2026-12-24 the model agreed with Decision 1 on 33 of 40 headlines. It answers
a label without a probability, so the stored score is fixed: +0.5, 0 or -0.5.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

LOCAL_NEWS_LIMIT = 120
BATCH_SIZE = 20
SCORES = {"negative": -0.5, "neutral": 0.0, "positive": 0.5}
SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "titulares": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"n": {"type": "integer"}, "tono": {"type": "string", "enum": list(SCORES)}},
                "required": ["n", "tono"],
            },
        }
    },
    "required": ["titulares"],
}


def build_prompt(rows: Sequence[Mapping[str, Any]]) -> str:
    return (
        "Clasifica el impacto de cada titular para la empresa indicada: negative, neutral o positive. "
        "Usa neutral si es informativo o no está claro.\n"
        + "\n".join(f"{number}. ({row['ticker']}) {row['headline']}" for number, row in enumerate(rows, start=1))
    )


def read_answer(answer: Mapping[str, Any], rows: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Updates for ``NewsRepository.update_sentiment_scores``; a headline the
    model skipped stays pending."""
    items = answer.get("titulares")
    labels = {
        item.get("n"): item.get("tono")
        for item in (items if isinstance(items, list) else [])
        if isinstance(item, Mapping)
    }
    return [
        {"id": row["id"], "sentiment_score": SCORES[label], "sentiment_label": label}
        for number, row in enumerate(rows, start=1)
        if (label := labels.get(number)) in SCORES
    ]
