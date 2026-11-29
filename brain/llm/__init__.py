"""Gemini LLM client, budget configuration, and PostgreSQL persistence.

Privacy rule (spec S2):
    Only PUBLIC data (market prices, public news headlines, macro series,
    model signals) may be sent through this package. The Google AI Studio
    free tier allows unpaid content to be used to improve products and
    reviewed by humans. Callers MUST NEVER pass rows or derived amounts from
    personal tables (``finance_*``, ``cfdi_documents``, ``investment_*``,
    ``retention_documents``, bank statements, or personal identifiers).
"""

from __future__ import annotations

from brain.llm.client import (
    BudgetExceeded,
    GeminiCallFailed,
    GeminiClient,
    GeminiError,
    GeminiNotConfigured,
)
from brain.llm.config import (
    BUDGET_TIMEZONE,
    GeminiConfig,
    ModelSpec,
    budget_window_bounds,
)
from brain.llm.repository import LLM_TABLES, LlmRepository

__all__ = [
    "BUDGET_TIMEZONE",
    "BudgetExceeded",
    "GeminiCallFailed",
    "GeminiClient",
    "GeminiConfig",
    "GeminiError",
    "GeminiNotConfigured",
    "LLM_TABLES",
    "LlmRepository",
    "ModelSpec",
    "budget_window_bounds",
]
