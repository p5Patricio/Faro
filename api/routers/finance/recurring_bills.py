"""Recurring bill and occurrence payment endpoints for personal finance."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import current_today, get_space, require_repository
from api.schemas import FinanceRecurringBillPayload, FinanceRecurringBillPaymentPayload
from api.services.finance import require_base_currency, with_next_due_date
from brain.finance.transactions import FinanceValidationError
from collector.local_repository import (
    LocalPostgresRecordNotFound,
    LocalPostgresRepository,
    PendingOccurrenceConflict,
)

router = APIRouter()


@router.get("/recurring-bills")
def get_recurring_bills(
    include_inactive: bool = Query(default=False),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        bills = repository.get_finance_recurring_bills(include_inactive=include_inactive, space=space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener los pagos recurrentes") from None
    return with_next_due_date(bills, today=current_today())


@router.put("/recurring-bills")
def put_recurring_bill(
    payload: FinanceRecurringBillPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """Create or edit a bill. An active bill always ends up with a pending
    occurrence (see ``upsert_finance_recurring_bill``); ``today`` is the
    machine-local date, matching every other date default in this module."""
    repository = require_repository(repository)
    row = payload.model_dump()
    try:
        row["currency"] = require_base_currency(row["currency"], subject="Los pagos recurrentes")
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    try:
        if row.get("account_id") and repository.get_finance_account(row["account_id"], space) is None:
            raise HTTPException(status_code=422, detail="La cuenta indicada no existe.")
        return repository.upsert_finance_recurring_bill(row, today=current_today(), space=space)
    except LocalPostgresRecordNotFound:
        raise HTTPException(status_code=404, detail="El pago recurrente indicado no existe.") from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar el pago recurrente") from None


@router.put("/recurring-bills/payments")
def put_recurring_bill_payment(
    payload: FinanceRecurringBillPaymentPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """Record an occurrence's status. Settling it (``paid`` / ``skipped``)
    also creates the bill's next pending occurrence; no ledger transaction is
    created (``transaction_id`` stays an optional link).

    A bill has one pending occurrence at a time: a ``pending`` status on a due
    date other than the current pending row answers 422 (repeating the write
    on that row's own date is fine)."""
    repository = require_repository(repository)
    row = payload.model_dump(exclude_unset=True)
    row.setdefault("status", "pending")
    # `paid_at` is a business-level value, not a payload field: the caller
    # only states the fact ("this got paid"); the timestamp is this router's
    # job, not something a client should have to compute itself. Any other
    # status clears it so a paid -> skipped correction leaves no stale time.
    row["paid_at"] = datetime.now(UTC).isoformat() if row["status"] == "paid" else None
    try:
        payment = repository.upsert_finance_recurring_bill_payment(row, space)
    except LocalPostgresRecordNotFound:
        raise HTTPException(status_code=422, detail="La transacción indicada no existe.") from None
    except PendingOccurrenceConflict as conflict:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Este pago recurrente ya tiene un vencimiento pendiente el {conflict.existing_due_date.isoformat()}. "
                f"Márcalo como pagado u omitido antes de dejar pendiente otra fecha "
                f"({conflict.requested_due_date.isoformat()})."
            ),
        ) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar el pago") from None
    if payment is None:
        raise HTTPException(status_code=404, detail="El pago recurrente indicado no existe.")
    return payment
