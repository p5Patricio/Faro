"""Operational alert evaluation and formatting for ticker health checks."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pandas as pd

from brain.market_time import price_age_hours


def build_operational_alerts(
    ticker: str,
    prices: pd.DataFrame,
    latest_prediction: dict[str, Any] | None,
    feedback_report: Any,
    max_price_age_hours: float,
    min_feedback_samples: int,
    min_accuracy: float,
    min_mean_outcome_return: float,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Evaluate price freshness, prediction availability, and feedback thresholds."""
    alerts: list[dict[str, Any]] = []
    now = now or datetime.now(tz=UTC)

    if prices.empty:
        alerts.append(
            {
                "severity": "critical",
                "code": "no_prices",
                "message": f"{ticker.upper()} no tiene precios registrados para analizar.",
                "details": {},
            }
        )
    elif "timestamp" not in prices.columns:
        alerts.append(
            {
                "severity": "warning",
                "code": "missing_price_timestamp",
                "message": "La última lectura de precios no incluye fecha ni hora.",
                "details": {},
            }
        )
    else:
        latest_price_at = pd.to_datetime(prices["timestamp"], utc=True, errors="coerce").max()
        if pd.isna(latest_price_at):
            alerts.append(
                {
                    "severity": "warning",
                    "code": "invalid_price_timestamp",
                    "message": "No se pudo leer la fecha de la última lectura de precios.",
                    "details": {},
                }
            )
        else:
            latest_price_dt = latest_price_at.to_pydatetime()
            age_hours = price_age_hours(ticker, latest_price_dt, now)
            if age_hours > max_price_age_hours:
                alerts.append(
                    {
                        "severity": "warning",
                        "code": "stale_prices",
                        "message": "La última lectura de precios está desactualizada.",
                        "details": {
                            "latest_price_at": latest_price_dt.isoformat(),
                            "age_hours": round(age_hours, 2),
                            "max_price_age_hours": max_price_age_hours,
                        },
                    }
                )

    if not latest_prediction:
        alerts.append(
            {
                "severity": "warning",
                "code": "no_prediction",
                "message": "Aún no hay una predicción reciente para este activo.",
                "details": {},
            }
        )

    summary = feedback_report.summary
    evaluated = int(summary.get("directional_predictions") or 0)
    accuracy = summary.get("directional_accuracy")
    mean_outcome_return = summary.get("mean_signal_return")

    if evaluated < min_feedback_samples:
        alerts.append(
            {
                "severity": "info",
                "code": "insufficient_feedback",
                "message": "Aún hay pocas predicciones comprobadas para medir qué tan estable es el modelo.",
                "details": {
                    "evaluated_predictions": evaluated,
                    "min_feedback_samples": min_feedback_samples,
                },
            }
        )
    else:
        if accuracy is not None and float(accuracy) < min_accuracy:
            alerts.append(
                {
                    "severity": "warning",
                    "code": "low_accuracy",
                    "message": "El porcentaje de acierto está por debajo del mínimo esperado.",
                    "details": {"accuracy": float(accuracy), "min_accuracy": min_accuracy},
                }
            )
        if mean_outcome_return is not None and float(mean_outcome_return) < min_mean_outcome_return:
            alerts.append(
                {
                    "severity": "warning",
                    "code": "negative_edge",
                    "message": "El rendimiento promedio observado está por debajo del mínimo esperado.",
                    "details": {
                        "mean_outcome_return": float(mean_outcome_return),
                        "min_mean_outcome_return": min_mean_outcome_return,
                    },
                }
            )

    return alerts


def format_operational_alerts(ticker: str, alerts: list[dict[str, Any]]) -> dict[str, Any]:
    """Wrap evaluated operational alerts with ticker, rollup status, and timestamp."""
    return {
        "ticker": ticker.upper(),
        "status": alert_status(alerts),
        "timestamp": datetime.now(tz=UTC).isoformat(),
        "alerts": alerts,
    }


def alert_status(alerts: list[dict[str, Any]]) -> str:
    """Return the highest severity present across alerts, or 'ok' when empty."""
    severities = {str(alert.get("severity", "info")) for alert in alerts}
    if "critical" in severities:
        return "critical"
    if "warning" in severities:
        return "warning"
    if "info" in severities:
        return "info"
    return "ok"
