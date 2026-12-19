"""Shared FastAPI dependencies and DB error wrapper for dashboard sibling routers."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime

from fastapi import Depends, HTTPException

from api.dependencies import get_repository
from collector.dashboard_repository import DashboardRepository
from collector.local_repository import LocalPostgresRepository

logger = logging.getLogger("faro.api")


def get_dashboard_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> DashboardRepository | None:
    if repository is None:
        return None
    return DashboardRepository(pool=repository.pool, connection=repository.connection)


def get_now() -> datetime:
    """Clock dependency so HTTP tests can inject a fixed reference timestamp."""
    return datetime.now(tz=UTC)


def run_db[T](
    repository: DashboardRepository | None,
    *,
    endpoint: str,
    subject: str,
    action: Callable[[DashboardRepository], T],
) -> T:
    if repository is None:
        raise HTTPException(status_code=503, detail=f"Base de datos no disponible para {subject}")
    try:
        return action(repository)
    except RuntimeError as error:
        logger.warning("endpoint=%s database error: %s: %s", endpoint, type(error).__name__, error)
        raise HTTPException(status_code=503, detail=f"No se pudo consultar {subject}") from None
