"""Paper-trading run persistence and response formatting helpers."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pandas as pd

from api.services.formatting import _isoformat_value
from collector.local_repository import LocalPostgresRepository


def persist_paper_trading_run(
    repository: LocalPostgresRepository,
    ticker: str,
    asset_id: str,
    predictions: pd.DataFrame,
    result: Any,
    params: dict[str, Any],
) -> str:
    """Persist a paper-trading simulation run and its timeline events."""
    model_run_id = _single_non_null_value(predictions, "model_run_id")
    started_at = result.timeline["timestamp"].min() if not result.timeline.empty else None
    ended_at = result.timeline["timestamp"].max() if not result.timeline.empty else None
    model_name = params.get("model_name") or _single_non_null_value(predictions, "model_name") or "model"
    model_version = params.get("model_version") or _single_non_null_value(predictions, "model_version") or "latest"
    name = f"{model_name}:{model_version}:{ticker.upper()}:paper"
    run_id = repository.create_paper_trading_run(
        name=name,
        model_run_id=model_run_id,
        asset_id=asset_id,
        metrics=result.metrics,
        params=params,
        started_at=started_at,
        ended_at=ended_at,
    )
    repository.insert_paper_trading_events(run_id, asset_id, result.timeline)
    return run_id


def format_paper_trading_response(
    ticker: str,
    result: Any,
    persisted_run_id: str | None = None,
) -> dict[str, Any]:
    """Serialize a paper-trading simulation result and timeline."""
    return {
        "ticker": ticker.upper(),
        "timestamp": datetime.now(tz=UTC).isoformat(),
        "persisted_run_id": persisted_run_id,
        "metrics": result.metrics,
        "timeline": [
            {
                "timestamp": _isoformat_value(row.get("timestamp")),
                "action": row.get("action"),
                "confidence": row.get("confidence"),
                "price": row.get("price"),
                "mark_return": row.get("mark_return"),
                "exposure": row.get("exposure"),
                "exposure_delta": row.get("exposure_delta"),
                "cost": row.get("cost"),
                "equity": row.get("equity"),
                "position_state": row.get("position_state"),
                "metadata": row.get("metadata") or {},
            }
            for row in result.timeline.to_dict(orient="records")
        ],
    }


def format_paper_trading_run_row(run: dict[str, Any]) -> dict[str, Any]:
    """Format a persisted paper-trading run summary row."""
    metrics = run.get("metrics") or {}
    params = run.get("params") or {}
    model = run.get("model_runs") or {}
    return {
        "id": run.get("id"),
        "name": run.get("name"),
        "started_at": run.get("started_at"),
        "ended_at": run.get("ended_at"),
        "created_at": run.get("created_at"),
        "metrics": {
            "initial_capital": metrics.get("initial_capital"),
            "final_equity": metrics.get("final_equity"),
            "total_return": metrics.get("total_return"),
            "max_drawdown": metrics.get("max_drawdown"),
            "signal_count": metrics.get("signal_count"),
            "trade_count": metrics.get("trade_count"),
            "active_signal_count": metrics.get("active_signal_count"),
            "average_abs_exposure": metrics.get("average_abs_exposure"),
            "open_exposure": metrics.get("open_exposure"),
            "open_position": metrics.get("open_position"),
            "last_price": metrics.get("last_price"),
            "profit_factor": metrics.get("profit_factor"),
            "fee_bps": metrics.get("fee_bps"),
            "slippage_bps": metrics.get("slippage_bps"),
            "allow_short": metrics.get("allow_short"),
        },
        "params": params,
        "model": {
            "name": model.get("model_name"),
            "version": model.get("model_version"),
            "run_id": run.get("model_run_id"),
            "feature_set": model.get("feature_set"),
            "label_method": model.get("label_method"),
            "horizon": model.get("horizon"),
        },
    }


def _single_non_null_value(frame: pd.DataFrame, column: str) -> str | None:
    if frame.empty or column not in frame.columns:
        return None
    values = [value for value in frame[column].dropna().unique().tolist() if value]
    return str(values[0]) if len(values) == 1 else None
