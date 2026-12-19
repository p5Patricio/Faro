"""Shared HTTP dependencies for personal-finance sub-routers."""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException

from collector.local_repository import LocalPostgresRepository


def require_repository(repository: LocalPostgresRepository | None) -> LocalPostgresRepository:
    if repository is None:
        raise HTTPException(
            status_code=503, detail="Base de datos no disponible para finanzas personales"
        )
    return repository


def current_today() -> date:
    """Resolve ``api.routers.finance._today`` at call time so tests can patch it."""
    import api.routers.finance as finance_pkg

    return finance_pkg._today()
