"""Shared HTTP dependencies for personal-finance sub-routers."""

from __future__ import annotations

from datetime import date

from fastapi import Depends, HTTPException, Query

from api.dependencies import get_repository
from collector.local_repository import LocalPostgresRepository
from collector.repositories.base import DEFAULT_SPACE_SLUG

SPACES_MIGRATION_PENDING_DETAIL = (
    "Los espacios de finanzas no están disponibles todavía: falta aplicar la migración 0020."
)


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


def get_space(
    space: str = Query(default=DEFAULT_SPACE_SLUG, description="Slug del espacio de finanzas."),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> str:
    """The slug of the requested finance space (default ``personal``), checked
    to exist: 503 until migration 0020 is applied, 404 for an unknown slug."""
    repository = require_repository(repository)
    try:
        if not repository.finance_spaces_available():
            raise HTTPException(status_code=503, detail=SPACES_MIGRATION_PENDING_DETAIL)
        found = repository.get_finance_space(space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener los espacios") from None
    if found is None:
        raise HTTPException(status_code=404, detail="No existe ese espacio.")
    return space
