"""Backtest history and analyst consensus endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.schemas import AnalystConsensusResponse
from api.services.backtests import format_analyst_consensus, format_backtest_history_row
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/backtests/{ticker}")
def get_backtest_history(
    ticker: str,
    limit: int = Query(default=10, ge=1, le=50),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> list[dict[str, Any]]:
    """Return recent backtest runs and metrics for a ticker."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        backtests = repository.get_backtests(asset_id=asset_id, limit=limit, ascending=False)
        return [format_backtest_history_row(row) for row in backtests.to_dict(orient="records")]
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error


@router.get("/analyst-consensus/{ticker}", response_model=AnalystConsensusResponse | None)
def get_analyst_consensus(
    ticker: str,
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any] | None:
    """Return the latest analyst consensus snapshot for a ticker, or null if absent."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        snapshot = repository.get_latest_analyst_consensus(asset_id)
        return format_analyst_consensus(ticker, snapshot) if snapshot else None
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error
