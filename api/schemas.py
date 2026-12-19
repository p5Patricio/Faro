"""Pydantic request and response schemas for market, prediction, and risk-profile endpoints."""

from __future__ import annotations

from pydantic import BaseModel, Field


class RiskProfilePayload(BaseModel):
    """Request payload for creating or updating a scoped risk profile."""

    name: str = Field(default="default", min_length=1, max_length=80)
    scope_type: str = Field(default="default", min_length=1, max_length=40)
    scope_value: str | None = Field(default=None, max_length=80)
    max_position_size: float = Field(default=0.10, ge=0, le=1)
    min_confidence_to_trade: float = Field(default=0.60, ge=0, le=1)
    max_expected_risk: float = Field(default=0.05, ge=0, le=1)
    stop_loss: float = Field(default=0.02, ge=0, le=1)
    take_profit: float = Field(default=0.04, ge=0, le=5)
    allow_short: bool = True


class AnalystConsensusResponse(BaseModel):
    """Response model for the latest analyst consensus snapshot of a ticker."""

    ticker: str
    source: str
    recommendation_key: str
    recommendation_mean: float
    analyst_count: int
    strong_buy: int
    buy: int
    hold: int
    sell: int
    strong_sell: int
    target_mean: float
    target_median: float
    target_high: float
    target_low: float
    fetched_at: str | None = None
