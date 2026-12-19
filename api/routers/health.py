"""Root and health-check endpoints for the Faro API."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query

from api.dependencies import get_app_config, get_repository
from app_config import AppConfig
from collector.local_repository import LocalPostgresRepository
from collector.schema_check import check_relations

router = APIRouter()


@router.get("/")
def read_root() -> dict[str, str]:
    """Return a simple liveness message at the API root."""
    return {"message": "API de Faro funcionando"}


@router.get("/api/health")
def get_health(
    include_schema: bool = Query(default=True),
    repository: LocalPostgresRepository | None = Depends(get_repository),
    config: AppConfig = Depends(get_app_config),
) -> dict[str, Any]:
    """Report API, database, and optional schema-migration readiness."""
    checks: dict[str, Any] = {
        "api": {"status": "ok"},
        "database": {"status": "ok" if repository is not None else "unavailable"},
    }
    status = "ok" if repository is not None else "degraded"

    if include_schema and repository is not None:
        relation_statuses = check_relations(repository)
        missing = [item for item in relation_statuses if not item.available]
        checks["schema"] = {
            "status": "ok" if not missing else "missing_relations",
            "missing": [item.name for item in missing],
            "relations": {item.name: item.available for item in relation_statuses},
        }
        if missing:
            status = "degraded"
    elif include_schema:
        checks["schema"] = {"status": "skipped", "reason": "database_unavailable"}

    return {
        "status": status,
        "environment": config.environment,
        "checks": checks,
        "timestamp": datetime.now(tz=UTC).isoformat(),
    }
