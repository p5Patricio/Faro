"""Formatting helpers for prediction analyses, history rows, and feedback reports."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

from api.services.formatting import _isoformat_value

_MODEL_VERSION_TS_14_RE = re.compile(r"(?:^|_)(\d{14})$")
_MODEL_VERSION_TS_8_RE = re.compile(r"(?:^|_)(\d{8})$")
_EXPLICIT_MODEL_TS_KEYS: tuple[str, ...] = ("model_trained_at", "trained_at", "model_created_at", "train_end")


def _parse_model_version_timestamp(version: Any) -> str | None:
    """Extract an ISO-8601 UTC timestamp from a trailing YYYYMMDDHHMMSS or YYYYMMDD version token."""
    if not isinstance(version, str):
        return None
    stripped = version.strip()
    if not stripped:
        return None
    match14 = _MODEL_VERSION_TS_14_RE.search(stripped)
    if match14:
        try:
            return datetime.strptime(match14.group(1), "%Y%m%d%H%M%S").replace(tzinfo=UTC).isoformat()
        except ValueError:
            return None
    match8 = _MODEL_VERSION_TS_8_RE.search(stripped)
    if match8:
        try:
            return datetime.strptime(match8.group(1), "%Y%m%d").replace(tzinfo=UTC).isoformat()
        except ValueError:
            return None
    return None


def _resolve_model_trained_at(prediction: dict[str, Any]) -> str | None:
    """Return the model training timestamp from explicit fields or a timestamped model_version."""
    for key in _EXPLICIT_MODEL_TS_KEYS:
        formatted = _isoformat_value(prediction.get(key))
        if formatted is not None:
            return formatted
    return _parse_model_version_timestamp(prediction.get("model_version"))


def format_prediction_analysis(prediction: dict[str, Any]) -> dict[str, Any]:
    """Format a prediction record as the analysis payload consumed by the UI."""
    metadata = prediction.get("metadata") or {}
    risk = metadata.get("risk") or {}
    probabilities = prediction.get("probabilities") or {}
    action = prediction.get("predicted_action") or prediction.get("action") or "HOLD"
    confidence = prediction.get("confidence") or 0

    reasons = [
        f"Modelo {prediction.get('model_name')}:{prediction.get('model_version')}",
        f"Feature set {prediction.get('feature_set')}",
    ]
    blocked = risk.get("blocked_reasons") or []
    if blocked:
        reasons.append(f"Bloqueada por riesgo: {', '.join(blocked)}")

    return {
        "signal": action,
        "confidence": float(confidence),
        "reason": "Prediccion versionada del modelo",
        "reasons": reasons,
        "probabilities": probabilities,
        "model": {
            "name": prediction.get("model_name"),
            "version": prediction.get("model_version"),
            "run_id": prediction.get("model_run_id"),
            "feature_set": prediction.get("feature_set"),
            "label_method": prediction.get("label_method"),
            "horizon": prediction.get("horizon"),
            "trained_at": _resolve_model_trained_at(prediction),
        },
        "risk": {
            "position_size": risk.get("position_size", 0),
            "stop_loss": risk.get("stop_loss"),
            "take_profit": risk.get("take_profit"),
            "blocked_reasons": blocked,
            "pre_risk_action": risk.get("pre_risk_action"),
            "profile_source": risk.get("profile_source"),
            "profile_name": risk.get("profile_name"),
            "profile_scope": risk.get("profile_scope"),
            "profile_scope_value": risk.get("profile_scope_value"),
        },
        "feedback": {
            "actual_label": prediction.get("actual_label"),
            "is_correct": prediction.get("is_correct"),
            "outcome_return": prediction.get("outcome_return"),
        },
        "indicators": {
            "rsi": None,
            "close": None,
            "sma_20": None,
        },
        "prediction_timestamp": prediction.get("timestamp"),
        "prediction_created_at": _isoformat_value(prediction.get("prediction_created_at")),
        "expected_return": prediction.get("expected_return"),
        "expected_risk": prediction.get("expected_risk"),
    }


def format_feedback_report(report: Any) -> dict[str, Any]:
    """Serialize a prediction feedback report into summary, action, and confidence buckets."""
    return {
        "summary": report.summary,
        "by_action": [
            {
                "action": row.get("predicted_action"),
                "count": row.get("count"),
                "accuracy": row.get("accuracy"),
                "mean_confidence": row.get("mean_confidence"),
                "mean_outcome_return": row.get("mean_outcome_return"),
                "total_outcome_return": row.get("total_outcome_return"),
            }
            for row in report.by_action
        ],
        "by_confidence_bucket": [
            {
                "bucket": row.get("confidence_bucket"),
                "count": row.get("count"),
                "accuracy": row.get("accuracy"),
                "mean_confidence": row.get("mean_confidence"),
                "mean_outcome_return": row.get("mean_outcome_return"),
                "total_outcome_return": row.get("total_outcome_return"),
            }
            for row in report.by_confidence_bucket
        ],
    }


def format_prediction_history_row(prediction: dict[str, Any]) -> dict[str, Any]:
    """Format a single prediction-history record with model, risk, and feedback blocks."""
    metadata = prediction.get("metadata") or {}
    risk = metadata.get("risk") or {}
    blocked = risk.get("blocked_reasons") or []
    return {
        "prediction_id": prediction.get("prediction_id"),
        "ticker": prediction.get("ticker"),
        "timestamp": prediction.get("timestamp"),
        "created_at": prediction.get("prediction_created_at"),
        "action": prediction.get("predicted_action") or prediction.get("action") or "HOLD",
        "confidence": prediction.get("confidence"),
        "probabilities": prediction.get("probabilities") or {},
        "expected_return": prediction.get("expected_return"),
        "expected_risk": prediction.get("expected_risk"),
        "model": {
            "name": prediction.get("model_name"),
            "version": prediction.get("model_version"),
            "run_id": prediction.get("model_run_id"),
            "feature_set": prediction.get("feature_set"),
            "label_method": prediction.get("label_method"),
            "horizon": prediction.get("horizon"),
            "trained_at": _resolve_model_trained_at(prediction),
        },
        "risk": {
            "position_size": risk.get("position_size", 0),
            "stop_loss": risk.get("stop_loss"),
            "take_profit": risk.get("take_profit"),
            "blocked_reasons": blocked,
        },
        "feedback": {
            "actual_label": prediction.get("actual_label"),
            "is_correct": prediction.get("is_correct"),
            "outcome_return": prediction.get("outcome_return"),
        },
    }
