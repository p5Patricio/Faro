"""Model IDs, daily budgets, RPM limits, and Pacific-time budget windows.

Google AI Studio resets daily RPD quotas at midnight Pacific time
(``America/Los_Angeles``, observing US DST transitions), so Faro evaluates
every daily budget window in ``America/Los_Angeles`` rather than UTC or local
machine time.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

BUDGET_TIMEZONE = "America/Los_Angeles"
_BUDGET_TZ = ZoneInfo(BUDGET_TIMEZONE)

DEFAULT_MODEL_ANALYSIS = "gemini-4-hydrogen"
DEFAULT_MODEL_DIGEST = "gemini-3.8-flash"
DEFAULT_MODEL_DECISIONS = "gemini-decision-1"
DEFAULT_MODEL_EMBEDDING = "gemini-embedding-2"

DEFAULT_BUDGET_ANALYSIS = 15
DEFAULT_BUDGET_DIGEST = 15
DEFAULT_BUDGET_DECISIONS = 5000
DEFAULT_BUDGET_EMBEDDING = 1000

DEFAULT_RPM_ANALYSIS = 5
DEFAULT_RPM_DIGEST = 5
DEFAULT_RPM_DECISIONS = 200
DEFAULT_RPM_EMBEDDING = 100

DEFAULT_TIMEOUT_SECONDS = 180.0  # long prompts on Flash/Hydrogen exceeded 60 s in real runs


def canonical_model_name(model: str) -> str:
    """Strip an optional ``models/`` prefix so budget tracking is consistent."""
    cleaned = model.strip()
    if cleaned.startswith("models/"):
        return cleaned[len("models/") :]
    return cleaned


def budget_window_bounds(now: datetime | None = None) -> tuple[datetime, datetime]:
    """Return ``[start, end)`` for the current calendar day in ``America/Los_Angeles``.

    AI Studio RPD quotas reset at 00:00 Pacific time; constructing start and end
    as zoned midnights handles spring-forward (23 h) and fall-back (25 h) DST
    days accurately when compared against Postgres ``timestamptz`` values.
    """
    reference = now if now is not None else datetime.now(tz=UTC)
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=UTC)
    local = reference.astimezone(_BUDGET_TZ)
    day = local.date()
    next_day = day + timedelta(days=1)
    start = datetime(day.year, day.month, day.day, tzinfo=_BUDGET_TZ)
    end = datetime(next_day.year, next_day.month, next_day.day, tzinfo=_BUDGET_TZ)
    return start, end


def _read_str(env: Mapping[str, str], name: str, default: str) -> str:
    raw = env.get(name)
    if raw is None or raw.strip() == "":
        return default
    return canonical_model_name(raw)


def _read_non_negative_int(env: Mapping[str, str], name: str, default: int) -> int:
    raw = env.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        raise RuntimeError(f"{name} must be an integer") from None
    if value < 0:
        raise RuntimeError(f"{name} must be non-negative")
    return value


def _read_positive_float(env: Mapping[str, str], name: str, default: float) -> float:
    raw = env.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = float(raw.strip())
    except ValueError:
        raise RuntimeError(f"{name} must be a number") from None
    if value <= 0:
        raise RuntimeError(f"{name} must be positive")
    return value


@dataclass(frozen=True)
class ModelSpec:
    role: str
    model: str
    daily_budget: int
    rpm: int


@dataclass(frozen=True)
class GeminiConfig:
    api_key: str | None = field(default=None, repr=False)
    models: tuple[ModelSpec, ...] = (
        ModelSpec("analysis", DEFAULT_MODEL_ANALYSIS, DEFAULT_BUDGET_ANALYSIS, DEFAULT_RPM_ANALYSIS),
        ModelSpec("digest", DEFAULT_MODEL_DIGEST, DEFAULT_BUDGET_DIGEST, DEFAULT_RPM_DIGEST),
        ModelSpec("decisions", DEFAULT_MODEL_DECISIONS, DEFAULT_BUDGET_DECISIONS, DEFAULT_RPM_DECISIONS),
        ModelSpec("embedding", DEFAULT_MODEL_EMBEDDING, DEFAULT_BUDGET_EMBEDDING, DEFAULT_RPM_EMBEDDING),
    )
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS
    window_timezone: str = BUDGET_TIMEZONE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> GeminiConfig:
        env = os.environ if environ is None else environ
        raw_key = env.get("GEMINI_API_KEY")
        api_key = raw_key.strip() if raw_key and raw_key.strip() else None

        models = (
            ModelSpec(
                role="analysis",
                model=_read_str(env, "GEMINI_MODEL_ANALYSIS", DEFAULT_MODEL_ANALYSIS),
                daily_budget=_read_non_negative_int(env, "GEMINI_BUDGET_ANALYSIS", DEFAULT_BUDGET_ANALYSIS),
                rpm=_read_non_negative_int(env, "GEMINI_RPM_ANALYSIS", DEFAULT_RPM_ANALYSIS),
            ),
            ModelSpec(
                role="digest",
                model=_read_str(env, "GEMINI_MODEL_DIGEST", DEFAULT_MODEL_DIGEST),
                daily_budget=_read_non_negative_int(env, "GEMINI_BUDGET_DIGEST", DEFAULT_BUDGET_DIGEST),
                rpm=_read_non_negative_int(env, "GEMINI_RPM_DIGEST", DEFAULT_RPM_DIGEST),
            ),
            ModelSpec(
                role="decisions",
                model=_read_str(env, "GEMINI_MODEL_DECISIONS", DEFAULT_MODEL_DECISIONS),
                daily_budget=_read_non_negative_int(env, "GEMINI_BUDGET_DECISIONS", DEFAULT_BUDGET_DECISIONS),
                rpm=_read_non_negative_int(env, "GEMINI_RPM_DECISIONS", DEFAULT_RPM_DECISIONS),
            ),
            ModelSpec(
                role="embedding",
                model=_read_str(env, "GEMINI_MODEL_EMBEDDING", DEFAULT_MODEL_EMBEDDING),
                daily_budget=_read_non_negative_int(env, "GEMINI_BUDGET_EMBEDDING", DEFAULT_BUDGET_EMBEDDING),
                rpm=_read_non_negative_int(env, "GEMINI_RPM_EMBEDDING", DEFAULT_RPM_EMBEDDING),
            ),
        )
        return cls(
            api_key=api_key,
            models=models,
            timeout_seconds=_read_positive_float(env, "GEMINI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS),
        )

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    def spec_for_model(self, model: str) -> ModelSpec | None:
        target = canonical_model_name(model)
        for spec in self.models:
            if spec.model == target:
                return spec
        return None

    def spec_for_role(self, role: str) -> ModelSpec:
        for spec in self.models:
            if spec.role == role:
                return spec
        raise KeyError(f"Unknown Gemini model role: {role}")

    def budget_for(self, model: str) -> int | None:
        spec = self.spec_for_model(model)
        return spec.daily_budget if spec is not None else None

    def rpm_for(self, model: str) -> int | None:
        spec = self.spec_for_model(model)
        return spec.rpm if spec is not None else None
