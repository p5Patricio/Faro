"""Paper-trading simulation and persisted run history endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.services.paper_trading import (
    format_paper_trading_response,
    format_paper_trading_run_row,
    persist_paper_trading_run,
)
from brain.paper_trading import PaperTradingConfig, load_paper_trading_inputs, run_paper_trading
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/paper-trading/{ticker}")
def get_paper_trading(
    ticker: str,
    limit: int = Query(default=100, ge=1, le=500),
    model_name: str | None = Query(default=None),
    model_version: str | None = Query(default=None),
    initial_capital: float = Query(default=10_000.0, gt=0),
    default_position_size: float = Query(default=0.10, ge=0, le=1),
    fee_bps: float = Query(default=5.0, ge=0),
    slippage_bps: float = Query(default=5.0, ge=0),
    allow_short: bool = Query(default=True),
    persist: bool = Query(default=False),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Run a paper-trading simulation over recent predictions and optionally persist it."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        predictions, prices = load_paper_trading_inputs(
            repository, asset_id, limit, model_name=model_name, model_version=model_version
        )
        result = run_paper_trading(
            predictions,
            prices,
            PaperTradingConfig(
                initial_capital=initial_capital,
                default_position_size=default_position_size,
                fee_bps=fee_bps,
                slippage_bps=slippage_bps,
                allow_short=allow_short,
            ),
        )
        persisted_run_id = None
        if persist:
            persisted_run_id = persist_paper_trading_run(
                repository=repository,
                ticker=ticker,
                asset_id=asset_id,
                predictions=predictions,
                result=result,
                params={
                    "limit": limit,
                    "model_name": model_name,
                    "model_version": model_version,
                    "initial_capital": initial_capital,
                    "default_position_size": default_position_size,
                    "fee_bps": fee_bps,
                    "slippage_bps": slippage_bps,
                    "allow_short": allow_short,
                },
            )
        return format_paper_trading_response(ticker, result, persisted_run_id=persisted_run_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error


@router.get("/paper-trading-runs/{ticker}")
def get_paper_trading_runs(
    ticker: str,
    limit: int = Query(default=10, ge=1, le=100),
    model_run_id: str | None = Query(default=None),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> list[dict[str, Any]]:
    """Return persisted paper-trading run summaries for a ticker."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        runs = repository.get_paper_trading_runs(
            asset_id=asset_id,
            model_run_id=model_run_id,
            limit=limit,
            ascending=False,
        )
        return [format_paper_trading_run_row(row) for row in runs.to_dict(orient="records")]
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error
