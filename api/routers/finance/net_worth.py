"""Net worth snapshot endpoints for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import get_space, require_repository
from api.schemas import FinanceNetWorthSnapshotPayload
from api.services.finance import resolve_net_worth_item, with_liquidity
from brain.finance.transactions import FinanceValidationError
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/net-worth")
def get_net_worth(
    limit: int = Query(default=24, ge=1, le=200),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        snapshots = repository.get_finance_net_worth_snapshots(limit=limit, space=space)
        flags_available = repository.net_worth_liquidity_flags_available()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener los patrimonios") from None
    return [with_liquidity(snapshot, flags_available=flags_available) for snapshot in snapshots]


@router.put("/net-worth")
def put_net_worth(
    payload: FinanceNetWorthSnapshotPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        items = [resolve_net_worth_item(item) for item in payload.items]
    except FinanceValidationError as error:
        raise HTTPException(status_code=422, detail=error.detail) from None
    try:
        snapshot = repository.upsert_finance_net_worth_snapshot(
            snapshot_date=payload.snapshot_date,
            notes=payload.notes,
            items=items,
            space=space,
        )
        flags_available = repository.net_worth_liquidity_flags_available()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar el patrimonio") from None
    return with_liquidity(snapshot, flags_available=flags_available)
