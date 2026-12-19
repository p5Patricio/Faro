"""Financial goal endpoints for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from api.dependencies import get_repository
from api.routers.finance.common import require_repository
from api.schemas import FinanceGoalPayload
from api.services.finance import FinanceValidationError, require_base_currency
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/goals")
def get_goals(repository: LocalPostgresRepository | None = Depends(get_repository)):
    repository = require_repository(repository)
    try:
        return repository.get_finance_goals()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las metas") from None


@router.put("/goals")
def put_goal(
    payload: FinanceGoalPayload,
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    row = payload.model_dump()
    try:
        row["currency"] = require_base_currency(row["currency"], subject="Las metas")
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    try:
        return repository.upsert_finance_goal(row)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la meta") from None
