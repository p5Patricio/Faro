"""Shared HTTP error and repository-failure logging helpers for the Faro API."""

from __future__ import annotations

import logging
import sys

from fastapi import HTTPException

logger = logging.getLogger("faro.api")

DATABASE_UNAVAILABLE_DETAIL = (
    "La base de datos no está disponible; falta información aquí hasta que vuelva a responder."
)


def database_unavailable() -> HTTPException:
    """Return the standard 503 exception when the database cannot serve a request."""
    return HTTPException(status_code=503, detail=DATABASE_UNAVAILABLE_DETAIL)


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
