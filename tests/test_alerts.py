"""Tests for plain neutral Mexican Spanish operational alert messages."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace

import pandas as pd

from api.services.alerts import build_operational_alerts


def _feedback(evaluated: int, accuracy: float | None = None, mean_return: float | None = None) -> SimpleNamespace:
    return SimpleNamespace(
        summary={
            "evaluated_predictions": evaluated,
            "directional_predictions": evaluated,
            "directional_accuracy": accuracy,
            "mean_signal_return": mean_return,
        }
    )


def test_build_operational_alerts_uses_plain_spanish_for_all_codes() -> None:
    now = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)

    no_prices = build_operational_alerts(
        "aapl", pd.DataFrame(), None, _feedback(2), 72.0, 10, 0.5, 0.0, now=now
    )
    by_code = {alert["code"]: alert["message"] for alert in no_prices}
    assert by_code == {
        "no_prices": "AAPL no tiene precios registrados para analizar.",
        "no_prediction": "Aún no hay una predicción reciente para este activo.",
        "insufficient_feedback": "Aún hay pocas predicciones comprobadas para medir qué tan estable es el modelo.",
    }

    missing_ts = build_operational_alerts(
        "AAPL",
        pd.DataFrame({"close": [100.0]}),
        {"predicted_action": "HOLD"},
        _feedback(20, 0.6, 0.01),
        72.0,
        10,
        0.5,
        0.0,
        now=now,
    )
    assert missing_ts[0]["code"] == "missing_price_timestamp"
    assert missing_ts[0]["message"] == "La última lectura de precios no incluye fecha ni hora."

    invalid_ts = build_operational_alerts(
        "AAPL",
        pd.DataFrame({"timestamp": ["not-a-date"], "close": [100.0]}),
        {"predicted_action": "HOLD"},
        _feedback(20, 0.6, 0.01),
        72.0,
        10,
        0.5,
        0.0,
        now=now,
    )
    assert invalid_ts[0]["code"] == "invalid_price_timestamp"
    assert invalid_ts[0]["message"] == "No se pudo leer la fecha de la última lectura de precios."

    degraded = build_operational_alerts(
        "AAPL",
        pd.DataFrame({"timestamp": [pd.Timestamp("2026-12-01T00:00:00Z")], "close": [100.0]}),
        None,
        _feedback(20, 0.2, -0.05),
        24.0,
        10,
        0.5,
        0.0,
        now=now,
    )
    degraded_by_code = {alert["code"]: alert["message"] for alert in degraded}
    assert degraded_by_code == {
        "stale_prices": "La última lectura de precios está desactualizada.",
        "no_prediction": "Aún no hay una predicción reciente para este activo.",
        "low_accuracy": "El porcentaje de acierto está por debajo del mínimo esperado.",
        "negative_edge": "El rendimiento promedio observado está por debajo del mínimo esperado.",
    }
    for message in degraded_by_code.values():
        assert "timestamp" not in message.lower()
