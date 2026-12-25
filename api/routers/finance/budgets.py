"""Budget endpoints for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import get_space, require_repository
from api.schemas import FinanceBudgetPayload
from api.services.finance import MONTH_PATTERN, require_base_currency
from brain.finance.transactions import FinanceValidationError
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/budgets")
def get_budgets(
    month: str | None = Query(default=None, pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        return repository.get_finance_budgets(month=month, space=space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener los presupuestos") from None


@router.put("/budgets")
def put_budget(
    payload: FinanceBudgetPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    row = payload.model_dump()
    try:
        row["currency"] = require_base_currency(row["currency"], subject="Los presupuestos")
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    try:
        return repository.upsert_finance_budget(row, space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar el presupuesto") from None
