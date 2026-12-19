"""Prediction history, feedback summary, and operational alert endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.services.alerts import build_operational_alerts, format_operational_alerts
from api.services.predictions import format_feedback_report, format_prediction_history_row
from brain.feedback import analyze_prediction_feedback
from collector.local_repository import LocalPostgresRepository
from ops.notification_rules import (
    DEFAULT_MAX_PRICE_AGE_HOURS,
    DEFAULT_MIN_ACCURACY,
    DEFAULT_MIN_FEEDBACK_SAMPLES,
    DEFAULT_MIN_MEAN_OUTCOME_RETURN,
)

router = APIRouter()


@router.get("/predictions/{ticker}")
def get_prediction_history(
    ticker: str,
    limit: int = Query(default=20, ge=1, le=100),
    model_name: str | None = Query(default=None),
    model_version: str | None = Query(default=None),
    only_evaluated: bool = Query(default=False),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> list[dict[str, Any]]:
    """Return prediction audit rows for a ticker with NaN feedback values normalized to null."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        feedback = repository.get_prediction_feedback(
            asset_id=asset_id,
            model_name=model_name,
            model_version=model_version,
            only_evaluated=only_evaluated,
            limit=limit,
            ascending=False,
        )
        # Predictions not evaluated yet have NaN in the feedback columns; NaN is not
        # valid JSON, so the response would fail with a 500 (seen as CORS in the browser).
        records = feedback.astype(object).where(feedback.notna(), None).to_dict(orient="records")
        return [format_prediction_history_row(row) for row in records]
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error


@router.get("/feedback/{ticker}")
def get_feedback_summary(
    ticker: str,
    limit: int = Query(default=250, ge=1, le=1000),
    model_name: str | None = Query(default=None),
    model_version: str | None = Query(default=None),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Return aggregated prediction quality metrics for evaluated predictions."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        feedback = repository.get_prediction_feedback(
            asset_id=asset_id,
            model_name=model_name,
            model_version=model_version,
            only_evaluated=True,
            limit=limit,
            ascending=False,
        )
        return format_feedback_report(analyze_prediction_feedback(feedback))
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error


@router.get("/alerts/{ticker}")
def get_operational_alerts(
    ticker: str,
    max_price_age_hours: float = Query(default=DEFAULT_MAX_PRICE_AGE_HOURS, gt=0),
    min_feedback_samples: int = Query(default=DEFAULT_MIN_FEEDBACK_SAMPLES, ge=1, le=1000),
    min_accuracy: float = Query(default=DEFAULT_MIN_ACCURACY, ge=0, le=1),
    min_mean_outcome_return: float = Query(default=DEFAULT_MIN_MEAN_OUTCOME_RETURN, ge=-1, le=1),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Evaluate operational health alerts for a ticker against notification thresholds."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        prices = repository.get_prices(asset_id, limit=1, ascending=False)
        prediction = repository.get_latest_prediction(asset_id=asset_id)
        feedback = repository.get_prediction_feedback(
            asset_id=asset_id,
            only_evaluated=True,
            limit=max(min_feedback_samples, 250),
            ascending=False,
        )
        feedback_report = analyze_prediction_feedback(feedback)
        alerts = build_operational_alerts(
            ticker=ticker,
            prices=prices,
            latest_prediction=prediction,
            feedback_report=feedback_report,
            max_price_age_hours=max_price_age_hours,
            min_feedback_samples=min_feedback_samples,
            min_accuracy=min_accuracy,
            min_mean_outcome_return=min_mean_outcome_return,
        )
        return format_operational_alerts(ticker, alerts)
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error
