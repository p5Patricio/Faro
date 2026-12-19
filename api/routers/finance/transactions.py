"""Reference data (categories, accounts) and transaction endpoints for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import require_repository
from api.schemas import FinanceTransactionPayload
from api.services.finance import (
    MONTH_PATTERN,
    FinanceValidationError,
    apply_transaction_base_amounts,
)
from brain.finance.currency import normalize_currency
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/categories")
def get_categories(repository: LocalPostgresRepository | None = Depends(get_repository)):
    repository = require_repository(repository)
    try:
        return repository.get_finance_categories()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las categorias") from None


@router.get("/accounts")
def get_accounts(repository: LocalPostgresRepository | None = Depends(get_repository)):
    repository = require_repository(repository)
    try:
        return repository.get_finance_accounts()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las cuentas") from None


@router.get("/transactions")
def get_transactions(
    month: str | None = Query(default=None, pattern=MONTH_PATTERN),
    category_id: str | None = Query(default=None),
    account_id: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        return repository.get_finance_transactions(
            month=month, category_id=category_id, account_id=account_id, limit=limit
        )
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las transacciones") from None


@router.put("/transactions")
def put_transaction(
    payload: FinanceTransactionPayload,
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
        account = repository.get_finance_account(row["account_id"])
        existing = repository.get_finance_transaction_by_client_id(row["client_id"])
        apply_transaction_base_amounts(row, account=account, existing=existing)
        return repository.upsert_finance_transaction(row)
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la transaccion") from None
