"""Shared HTTP error and repository-failure logging helpers for the Faro API."""

from __future__ import annotations

import logging
import math
import sys
from typing import Any

from fastapi import HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger("faro.api")

DATABASE_UNAVAILABLE_DETAIL = (
    "La base de datos no está disponible; falta información aquí hasta que vuelva a responder."
)


def database_unavailable() -> HTTPException:
    """Return the standard 503 exception when the database cannot serve a request."""
    return HTTPException(status_code=503, detail=DATABASE_UNAVAILABLE_DETAIL)


def _json_safe(value: Any) -> Any:
    """Spell out the floats JSON cannot represent (NaN and the infinities)."""
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    return value


async def validation_error_response(_request: Request, error: RequestValidationError) -> JSONResponse:
    """FastAPI's 422 body, which echoes the rejected input: a NaN there would crash the response."""
    return JSONResponse(status_code=422, content={"detail": _json_safe(jsonable_encoder(error.errors()))})


def log_repo_error(error: Exception, *, ticker: str | None = None) -> None:
    """Log repository failures so operators can diagnose 503 responses. The
    endpoint name is read from the calling handler's frame."""
    endpoint = sys._getframe(1).f_code.co_name
    logger.warning(
        "endpoint=%s ticker=%s repository error: %s: %s",
        endpoint,
        ticker or "-",
        type(error).__name__,
        error,
        exc_info=error,
    )
