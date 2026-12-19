"""Risk-profile normalization, formatting, and prediction-adjustment helpers."""

from __future__ import annotations

from typing import Any

import pandas as pd

from brain.risk import RiskPolicy, apply_risk_policy


def format_risk_profile(profile: dict[str, Any] | None, source: str) -> dict[str, Any]:
    """Serialize a stored or default risk profile for HTTP responses."""
    policy = risk_policy_from_profile(profile)
    return {
        "source": source,
        "is_default": source != "user",
        "profile": {
            "name": (profile or {}).get("name", "default"),
            "scope_type": (profile or {}).get("scope_type", "default"),
            "scope_value": (profile or {}).get("scope_value", ""),
            "max_position_size": policy.max_position_size,
            "min_confidence_to_trade": policy.min_confidence_to_trade,
            "max_expected_risk": policy.max_expected_risk,
            "stop_loss": policy.stop_loss,
            "take_profit": policy.take_profit,
            "allow_short": policy.allow_short,
        },
    }


def risk_policy_from_profile(profile: dict[str, Any] | None) -> RiskPolicy:
    """Build a RiskPolicy from a stored profile mapping or return defaults."""
    default_policy = RiskPolicy()
    if not profile:
        return default_policy
    return RiskPolicy(
        max_position_size=float(profile.get("max_position_size", default_policy.max_position_size)),
        min_confidence_to_trade=float(profile.get("min_confidence_to_trade", default_policy.min_confidence_to_trade)),
        max_expected_risk=float(profile.get("max_expected_risk", default_policy.max_expected_risk)),
        stop_loss=float(profile.get("stop_loss", default_policy.stop_loss)),
        take_profit=float(profile.get("take_profit", default_policy.take_profit)),
        allow_short=bool(profile.get("allow_short", default_policy.allow_short)),
    )


def normalize_risk_profile_scope(scope_type: str, scope_value: str | None) -> tuple[str, str]:
    """Validate and normalize a risk profile scope pair; raises ValueError on invalid input."""
    normalized_type = scope_type.strip().lower()
    if normalized_type not in {"default", "asset_class", "ticker"}:
        raise ValueError("scope_type debe ser default, asset_class o ticker")
    if normalized_type == "default":
        return normalized_type, ""

    normalized_value = (scope_value or "").strip()
    if not normalized_value:
        raise ValueError("scope_value es requerido para perfiles por scope")
    if normalized_type == "ticker":
        normalized_value = normalized_value.upper()
    else:
        normalized_value = normalized_value.lower()
    return normalized_type, normalized_value


def apply_user_risk_profile_to_prediction(
    prediction: dict[str, Any],
    profile: dict[str, Any],
) -> dict[str, Any]:
    """Re-apply a user's risk policy over a prediction's pre-risk action."""
    metadata = dict(prediction.get("metadata") or {})
    current_risk = dict(metadata.get("risk") or {})
    base_action = (
        current_risk.get("pre_risk_action")
        or prediction.get("predicted_action")
        or prediction.get("action")
        or "HOLD"
    )
    prediction_frame = pd.DataFrame(
        [
            {
                "action": base_action,
                "confidence": prediction.get("confidence") or 0,
                "expected_risk": prediction.get("expected_risk"),
                "metadata": metadata,
            }
        ]
    )
    adjusted = apply_risk_policy(prediction_frame, risk_policy_from_profile(profile)).iloc[0]
    adjusted_prediction = dict(prediction)
    adjusted_prediction["predicted_action"] = adjusted["action"]
    adjusted_prediction["metadata"] = adjusted["metadata"]
    adjusted_prediction["metadata"]["risk"]["profile_source"] = "user"
    adjusted_prediction["metadata"]["risk"]["profile_name"] = profile.get("name", "default")
    adjusted_prediction["metadata"]["risk"]["profile_scope"] = profile.get("scope_type", "default")
    adjusted_prediction["metadata"]["risk"]["profile_scope_value"] = profile.get("scope_value", "")
    return adjusted_prediction
