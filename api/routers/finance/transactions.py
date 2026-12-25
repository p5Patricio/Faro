"""Reference data (categories, accounts) and transaction endpoints for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import (
    SPACES_MIGRATION_PENDING_DETAIL,
    get_space,
    require_repository,
)
from api.schemas import FinanceTransactionPayload
from api.services.finance import MONTH_PATTERN
from brain.finance.currency import normalize_currency
from brain.finance.transactions import FinanceValidationError, apply_transaction_base_amounts
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/spaces")
def get_spaces(repository: LocalPostgresRepository | None = Depends(get_repository)):
    """The finance spaces the UI's selector lists; ``personal`` first."""
    repository = require_repository(repository)
    try:
        if not repository.finance_spaces_available():
            raise HTTPException(status_code=503, detail=SPACES_MIGRATION_PENDING_DETAIL)
        return repository.get_finance_spaces()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener los espacios") from None


@router.get("/categories")
def get_categories(repository: LocalPostgresRepository | None = Depends(get_repository)):
    repository = require_repository(repository)
    try:
        return repository.get_finance_categories()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las categorias") from None


@router.get("/accounts")
def get_accounts(
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        return repository.get_finance_accounts(space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las cuentas") from None


@router.get("/transactions")
def get_transactions(
    month: str | None = Query(default=None, pattern=MONTH_PATTERN),
    category_id: str | None = Query(default=None),
    account_id: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        return repository.get_finance_transactions(
            month=month, category_id=category_id, account_id=account_id, limit=limit, space=space
        )
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las transacciones") from None


@router.put("/transactions")
def put_transaction(
    payload: FinanceTransactionPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    # exclude_unset (not exclude_none): a routine edit that doesn't mention
    # `deleted_at` or `category_id` must not clobber their current value on
    # conflict -- `_upsert_batch`'s ON CONFLICT DO UPDATE only touches
    # columns present in the payload. Soft-delete is an explicit PUT that
    # sets `deleted_at`, never an implicit side effect of an unrelated edit.
    row = payload.model_dump(exclude_unset=True)
    row.setdefault("source", "ui")
    row["currency"] = normalize_currency(row["currency"])
    try:
        account = repository.get_finance_account(row["account_id"], space)
        existing = repository.get_finance_transaction_by_client_id(row["client_id"], space)
        apply_transaction_base_amounts(row, account=account, existing=existing)
        return repository.upsert_finance_transaction(row, space)
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la transaccion") from None
