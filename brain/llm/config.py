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

# Free-tier limits of this project, read in AI Studio on 2026-12-24 (requests per
# day): Helium, Hydrogen and 3.8 Flash 20 each, 3.5 Flash-Lite 500, Decision 2
# 10,000. The heavy models only write the daily analysis, in this order.
ANALYSIS_ROLES = ("analysis", "analysis_2", "analysis_3")

# role -> (model, daily budget, requests per minute). Each value can be overridden
# with GEMINI_MODEL_<ROLE>, GEMINI_BUDGET_<ROLE> and GEMINI_RPM_<ROLE>.
MODEL_DEFAULTS: dict[str, tuple[str, int, int]] = {
    "analysis": ("gemini-helium", 15, 5),
    "analysis_2": ("gemini-4-hydrogen", 15, 5),
    "analysis_3": ("gemini-3.8-flash", 15, 5),
    "digest": ("gemini-3.5-flash-lite", 300, 15),
    "decisions": ("gemini-decision-2", 5000, 200),
    "embedding": ("gemini-embedding-2", 1000, 100),
}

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
    models: tuple[ModelSpec, ...] = tuple(ModelSpec(role, *spec) for role, spec in MODEL_DEFAULTS.items())
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS
    window_timezone: str = BUDGET_TIMEZONE

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> GeminiConfig:
        env = os.environ if environ is None else environ
        raw_key = env.get("GEMINI_API_KEY")
        api_key = raw_key.strip() if raw_key and raw_key.strip() else None

        models = tuple(
            ModelSpec(
                role=role,
                model=_read_str(env, f"GEMINI_MODEL_{role.upper()}", model),
                daily_budget=_read_non_negative_int(env, f"GEMINI_BUDGET_{role.upper()}", budget),
                rpm=_read_non_negative_int(env, f"GEMINI_RPM_{role.upper()}", rpm),
            )
            for role, (model, budget, rpm) in MODEL_DEFAULTS.items()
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

    def analysis_models(self) -> list[str]:
        """Models for the daily analysis, best first, without repeats."""
        return list(dict.fromkeys(spec.model for spec in self.models if spec.role in ANALYSIS_ROLES))

    def budget_for(self, model: str) -> int | None:
        spec = self.spec_for_model(model)
        return spec.daily_budget if spec is not None else None

    def rpm_for(self, model: str) -> int | None:
        spec = self.spec_for_model(model)
        return spec.rpm if spec is not None else None
