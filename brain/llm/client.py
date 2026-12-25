"""Google Gemini client wrapper with daily budget guard, RPM pacing, and audit logging.

Wraps ``google-genai`` (``api_version="v1beta"``) lazily so importing this module
or instantiating ``GeminiClient`` never touches the network and never fails when
``GEMINI_API_KEY`` is unset. Every call checks the daily Pacific-time budget,
paces per-model RPM, enforces a request timeout, and retries transient 5xx/timeout
errors with growing backoff (15 s, 60 s by default). A 429 is not retried: every
request, failed ones included, counts against the daily quota.

One attempt here is exactly one HTTP request (the SDK's own retries are turned
off) and one ``llm_calls`` row, written before the request leaves so a job that
is killed while waiting still leaves its request counted.
"""

from __future__ import annotations

import threading
import time
from collections import deque
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from brain.llm.config import GeminiConfig, canonical_model_name
from brain.llm.repository import LlmRepository

TModel = TypeVar("TModel", bound=BaseModel)

_RETRYABLE_ERROR_NAMES = frozenset(
    {"APITimeoutError", "APIConnectionError", "InternalServerError"}
)
_MAX_ERROR_CHARS = 1000
_UNFINISHED_ERROR = "interrupted before Gemini answered"


class GeminiError(RuntimeError):
    """Base error for Gemini client failures."""


class GeminiNotConfigured(GeminiError):
    """Raised when ``GEMINI_API_KEY`` is missing or blank."""


class BudgetExceeded(GeminiError):
    """Raised when a model has reached its daily call budget."""

    def __init__(self, *, model: str, used: int, budget: int) -> None:
        super().__init__(f"Daily Gemini budget reached for {model}: {used}/{budget}")
        self.model = model
        self.used = used
        self.budget = budget


class GeminiCallFailed(GeminiError):
    """Raised when a Gemini API call fails or returns an invalid payload."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


def _extract_status_code(exc: BaseException) -> int | None:
    for attr in ("status_code", "code"):
        value = getattr(exc, attr, None)
        if isinstance(value, int) and not isinstance(value, bool):
            return value
    return None


def _is_retryable(exc: BaseException, status_code: int | None) -> bool:
    if status_code is not None:
        return 500 <= status_code < 600
    if isinstance(exc, (TimeoutError, ConnectionError)):
        return True
    return exc.__class__.__name__ in _RETRYABLE_ERROR_NAMES


def _as_optional_int(value: Any) -> int | None:
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    return None


def _extract_tokens(response: Any) -> tuple[int | None, int | None]:
    usage = getattr(response, "usage", None)
    if usage is not None:
        inp = _as_optional_int(getattr(usage, "total_input_tokens", None))
        if inp is None:
            inp = _as_optional_int(getattr(usage, "input_tokens", None))
        out = _as_optional_int(getattr(usage, "total_output_tokens", None))
        if out is None:
            out = _as_optional_int(getattr(usage, "output_tokens", None))
        return inp, out

    meta = getattr(response, "usage_metadata", None)
    if meta is not None:
        inp = _as_optional_int(getattr(meta, "prompt_token_count", None))
        out = _as_optional_int(getattr(meta, "response_token_count", None))
        return inp, out

    return None, None


class GeminiClient:
    """Bounded, budget-enforced wrapper around ``google.genai.Client``."""

    def __init__(
        self,
        config: GeminiConfig | None = None,
        repository: LlmRepository | None = None,
        *,
        sdk_client: Any = None,
        clock: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], None] = time.sleep,
        now_fn: Callable[[], datetime] | None = None,
        retry_backoff_seconds: tuple[float, ...] | float = (15.0, 60.0),
    ) -> None:
        self.config = config if config is not None else GeminiConfig.from_env()
        self.repository = repository
        self._sdk_client = sdk_client
        self._clock = clock
        self._sleeper = sleeper
        self._now_fn = now_fn
        # One wait per retry; a float means a single retry (kept for tests).
        if isinstance(retry_backoff_seconds, (int, float)):
            retry_backoff_seconds = (float(retry_backoff_seconds),)
        self._retry_backoff_seconds = tuple(retry_backoff_seconds)
        self._pace_lock = threading.Lock()
        self._call_timestamps: dict[str, deque[float]] = {}

    def _get_sdk_client(self) -> Any:
        if not self.config.configured:
            raise GeminiNotConfigured("GEMINI_API_KEY is not configured")
        if self._sdk_client is None:
            from google import genai

            self._sdk_client = genai.Client(
                api_key=self.config.api_key,
                http_options={
                    "api_version": "v1beta",
                    "timeout": int(self.config.timeout_seconds * 1000),
                    # The SDK makes 5 attempts by default. Nested in our own
                    # retries, one failing call spent 20 requests: a whole day.
                    "retry_options": {"attempts": 1},
                },
            )
        return self._sdk_client

    def _sanitize_error(self, message: str) -> str:
        sanitized = message
        if self.config.api_key:
            sanitized = sanitized.replace(self.config.api_key, "[REDACTED]")
        return sanitized[:_MAX_ERROR_CHARS]

    def _current_now(self) -> datetime | None:
        return self._now_fn() if self._now_fn is not None else None

    def _check_budget(self, model: str, kind: str) -> None:
        if self.repository is None:
            return
        budget = self.config.budget_for(model)
        if budget is None:
            return
        now = self._current_now()
        used = self.repository.count_calls_today(model, now=now)
        if used >= budget:
            self.repository.insert_call(
                model=model,
                kind=kind,
                status="skipped_budget",
                error=f"daily budget reached ({used}/{budget})",
                called_at=now,
            )
            raise BudgetExceeded(model=model, used=used, budget=budget)

    def _pace_rpm(self, model: str) -> None:
        rpm = self.config.rpm_for(model)
        if rpm is None or rpm <= 0:
            return
        with self._pace_lock:
            window = self._call_timestamps.setdefault(model, deque())
            now = self._clock()
            while window and now - window[0] >= 60.0:
                window.popleft()
            if len(window) >= rpm:
                wait_seconds = (window[0] + 60.0) - now
                if wait_seconds > 0:
                    self._sleeper(wait_seconds)
                now = self._clock()
                while window and now - window[0] >= 60.0:
                    window.popleft()
            window.append(now)

    def _begin_call(self, model: str, kind: str) -> str | None:
        if self.repository is None:
            return None
        return self.repository.insert_call(
            model=model, kind=kind, status="error", error=_UNFINISHED_ERROR, called_at=self._current_now()
        )

    def _finish_call(self, call_id: str | None, *, response: Any = None, error: str | None = None) -> None:
        if self.repository is None or call_id is None:
            return
        input_tokens, output_tokens = _extract_tokens(response)
        self.repository.finish_call(
            call_id,
            status="ok" if error is None else "error",
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            error=self._sanitize_error(error) if error is not None else None,
        )

    def _invoke(
        self, model: str, kind: str, call: Callable[[Any], Any], *, max_retries: int | None = None
    ) -> tuple[Any, str | None]:
        """Return the response and its audit row id, which the caller finishes."""
        sdk = self._get_sdk_client()
        backoffs = self._retry_backoff_seconds if max_retries is None else self._retry_backoff_seconds[:max_retries]
        for attempt in range(len(backoffs) + 1):
            self._check_budget(model, kind)
            self._pace_rpm(model)
            call_id = self._begin_call(model, kind)
            try:
                return call(sdk), call_id
            except Exception as exc:  # noqa: BLE001 — SDK raises multiple hierarchies
                status = _extract_status_code(exc)
                message = self._sanitize_error(str(exc) or exc.__class__.__name__)
                self._finish_call(call_id, error=message)
                if attempt == len(backoffs) or not _is_retryable(exc, status):
                    raise GeminiCallFailed(message, status_code=status) from exc
                self._sleeper(backoffs[attempt])
        raise AssertionError("unreachable")

    def generate_json(
        self,
        model: str,
        prompt: Any,
        schema: type[TModel],
        kind: str,
        *,
        max_retries: int | None = None,
    ) -> TModel:
        """Call the Interactions API with a JSON schema and validate via Pydantic.

        ``max_retries`` caps retries for this call (callers with a fallback model
        use a low value so a saturated model does not stall the job)."""
        canonical = canonical_model_name(model)
        response_format = {
            "type": "text",
            "mime_type": "application/json",
            "schema": schema.model_json_schema(),
        }
        interaction, call_id = self._invoke(
            canonical,
            kind,
            lambda sdk: sdk.interactions.create(
                model=canonical,
                input=prompt,
                response_format=response_format,
                timeout=self.config.timeout_seconds,
            ),
            max_retries=max_retries,
        )
        output_text = getattr(interaction, "output_text", None)
        if not isinstance(output_text, str) or not output_text.strip():
            message = "Gemini interaction returned empty output_text"
            self._finish_call(call_id, response=interaction, error=message)
            raise GeminiCallFailed(message)

        try:
            parsed = schema.model_validate_json(output_text)
        except ValidationError as exc:
            message = f"Gemini output failed schema validation: {exc}"
            self._finish_call(call_id, response=interaction, error=message)
            raise GeminiCallFailed(message) from exc

        self._finish_call(call_id, response=interaction)
        return parsed

    def decide(
        self,
        model: str,
        input: Any,  # noqa: A002 — matches SDK parameter name
        questions: Mapping[str, Any],
        kind: str,
    ) -> dict[str, Any]:
        """Call ``client.decisions.create`` and return the map of question answers."""
        canonical = canonical_model_name(model)
        sdk_model = f"models/{canonical}"
        response, call_id = self._invoke(
            canonical,
            kind,
            lambda sdk: sdk.decisions.create(
                model=sdk_model,
                input=input,
                questions=questions,
                timeout=self.config.timeout_seconds,
            ),
        )
        answers = getattr(response, "answers", None)
        self._finish_call(call_id, response=response)
        return dict(answers) if answers is not None else {}

    def embed(
        self,
        texts: Sequence[str],
        kind: str,
        *,
        model: str | None = None,
    ) -> list[list[float]]:
        """Embed public texts with ``gemini-embedding-2`` via ``models.embed_content``."""
        canonical = canonical_model_name(
            model if model is not None else self.config.spec_for_role("embedding").model
        )
        if not self.config.configured:
            raise GeminiNotConfigured("GEMINI_API_KEY is not configured")
        if not texts:
            return []
        response, call_id = self._invoke(
            canonical,
            kind,
            lambda sdk: sdk.models.embed_content(
                model=canonical,
                contents=list(texts),
            ),
        )
        embeddings = getattr(response, "embeddings", None) or []
        vectors = [list(item.values) for item in embeddings if getattr(item, "values", None) is not None]
        self._finish_call(call_id, response=response)
        return vectors
