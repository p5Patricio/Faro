"""Auto-categorization endpoints: rules, apply, and the monthly trend."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import current_today, get_space, require_repository
from api.schemas import FinanceCategoryRulePayload
from api.services.finance import MONTH_PATTERN
from brain.finance.categorize import normalize_merchant
from collector.local_repository import LocalPostgresRepository

router = APIRouter()

RULES_MIGRATION_PENDING_DETAIL = (
    "La categorización automática no está disponible todavía: falta aplicar la migración 0021."
)
MIN_PATTERN_LENGTH = 3


def _require_rules(repository: LocalPostgresRepository | None) -> LocalPostgresRepository:
    repository = require_repository(repository)
    try:
        available = repository.finance_category_rules_available()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las reglas") from None
    if not available:
        raise HTTPException(status_code=503, detail=RULES_MIGRATION_PENDING_DETAIL)
    return repository


@router.get("/category-rules")
def get_category_rules(
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = _require_rules(repository)
    try:
        return repository.list_category_rules(space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las reglas") from None


@router.put("/category-rules")
def put_category_rule(
    payload: FinanceCategoryRulePayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """Teach a rule ("aplicar a parecidos") and apply it to the space's
    uncategorized rows."""
    repository = _require_rules(repository)
    if len(normalize_merchant(payload.pattern)) < MIN_PATTERN_LENGTH:
        raise HTTPException(status_code=422, detail="El texto de la regla es demasiado corto.")
    try:
        if not repository.finance_category_exists(str(payload.category_id)):
            raise HTTPException(status_code=422, detail="La categoría indicada no existe.")
        rule = repository.upsert_category_rule(payload.pattern, str(payload.category_id), payload.kind, space)
        result = repository.apply_category_rules(space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la regla") from None
    return {"rule": rule, "categorized": result["categorized"]}


@router.post("/categorize")
def post_categorize(
    month: str | None = Query(default=None, pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = _require_rules(repository)
    try:
        return repository.apply_category_rules(space, month)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo categorizar") from None


@router.get("/trend")
def get_trend(
    months: int = Query(default=6, ge=1, le=24),
    end: str | None = Query(default=None, pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """Income vs expense per month, oldest to newest, ending at ``end``."""
    repository = require_repository(repository)
    end_month = end or current_today().strftime("%Y-%m")
    try:
        return {"months": repository.finance_trend(space, months, end_month)}
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular la tendencia") from None
