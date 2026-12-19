"""User risk-profile read and update endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.schemas import RiskProfilePayload
from api.services.risk_profile import format_risk_profile, normalize_risk_profile_scope
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/risk-profile")
def get_risk_profile(
    scope_type: str = Query(default="default"),
    scope_value: str | None = Query(default=None),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Return the stored risk profile for a scope, or the default policy when none exists."""
    try:
        scope_type, scope_value = normalize_risk_profile_scope(scope_type, scope_value)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None

    if repository is None:
        raise database_unavailable()

    try:
        profile = repository.get_scoped_risk_profile(scope_type, scope_value)
    except RuntimeError as error:
        log_repo_error(error)
        raise database_unavailable() from error
    return format_risk_profile(profile, source="user" if profile else "default")


@router.put("/risk-profile")
def update_risk_profile(
    payload: RiskProfilePayload,
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Create or update a scoped risk profile in the repository."""
    if repository is None:
        raise database_unavailable()

    profile_payload = payload.model_dump()
    try:
        scope_type, scope_value = normalize_risk_profile_scope(
            str(profile_payload.pop("scope_type", "default")),
            profile_payload.pop("scope_value", None),
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None

    try:
        profile = repository.upsert_risk_profile(
            profile_payload,
            scope_type=scope_type,
            scope_value=scope_value,
        )
    except RuntimeError as error:
        log_repo_error(error)
        raise database_unavailable() from error
    return format_risk_profile(profile, source="user")
