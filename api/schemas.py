"""Pydantic request and response schemas for market, prediction, risk-profile, finance, and dashboard endpoints."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, StrictBool

from brain.finance.currency import BIGINT_MAX

# Every `*_cents` payload field lands in a `bigint` column: an amount beyond
# it is a client error (422 from validation), never a database error (503).
_MAX_CENTS = BIGINT_MAX

# A due date past this overflows the recurrence math (``date.max`` plus a
# period), so it is refused at validation (422) instead of failing later (500).
_MAX_DUE_DATE = date(2100, 12, 31)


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


class FinanceTransactionPayload(BaseModel):
    client_id: uuid.UUID
    account_id: uuid.UUID
    category_id: uuid.UUID | None = None
    kind: Literal["expense", "income", "transfer"]
    amount_cents: int = Field(ge=0, le=_MAX_CENTS)
    currency: str = Field(min_length=3, max_length=3)
    occurred_at: datetime
    merchant: str | None = None
    notes: str | None = None
    source: str = "ui"
    fx_rate_to_base: Decimal | None = None
    # No `amount_base_cents`: the base amount is always computed server-side
    # (see `apply_transaction_base_amounts`). Pydantic drops unknown keys, so
    # a client that still sends one is silently ignored, never trusted.
    deleted_at: datetime | None = None


class FinanceBudgetPayload(BaseModel):
    category_id: uuid.UUID
    period_month: date | None = None
    limit_cents: int = Field(ge=0, le=_MAX_CENTS)
    percent_of_income: Decimal | None = Field(default=None, ge=0, le=100)
    currency: str = Field(min_length=3, max_length=3)


class FinanceNetWorthItemPayload(BaseModel):
    is_asset: bool
    label: str
    item_type: str = "other"
    amount_cents: int = Field(ge=0, le=_MAX_CENTS)
    currency: str = Field(min_length=3, max_length=3)
    fx_rate_to_base: Decimal | None = None
    # Three states, told apart by whether the client sent the field at all
    # (`model_fields_set`): true / false classify the asset, an explicit null
    # means "not classified", and an absent field lets the repository keep the
    # classification the item already had or default it by `item_type`.
    # Ignored for liabilities.
    is_liquid: bool | None = None


class FinanceNetWorthSnapshotPayload(BaseModel):
    snapshot_date: date
    notes: str | None = None
    items: list[FinanceNetWorthItemPayload] = Field(default_factory=list)


class FinanceRecurringBillPayload(BaseModel):
    id: uuid.UUID | None = None
    name: str
    category_id: uuid.UUID | None = None
    account_id: uuid.UUID | None = None
    amount_cents: int = Field(ge=0, le=_MAX_CENTS)
    currency: str = Field(min_length=3, max_length=3)
    frequency: Literal[
        "weekly", "biweekly", "monthly", "bimonthly", "quarterly", "semiannual", "annual"
    ]
    anchor_due_date: date = Field(le=_MAX_DUE_DATE)
    reminder_days_before: int = Field(default=3, ge=0)
    is_active: bool = True
    notes: str | None = None


class FinanceRecurringBillPaymentPayload(BaseModel):
    bill_id: uuid.UUID
    due_date: date = Field(le=_MAX_DUE_DATE)
    status: Literal["pending", "paid", "skipped"] = "pending"
    transaction_id: uuid.UUID | None = None


class FinanceGoalPayload(BaseModel):
    id: uuid.UUID | None = None
    name: str
    target_amount_cents: int = Field(gt=0, le=_MAX_CENTS)
    current_amount_cents: int = Field(default=0, ge=0, le=_MAX_CENTS)
    currency: str = Field(min_length=3, max_length=3)
    target_date: date | None = None
    purpose_note: str | None = None
    is_achieved: bool = False


class NotificationRuleTogglePayload(BaseModel):
    enabled: StrictBool


class FinanceCategoryRulePayload(BaseModel):
    pattern: str = Field(min_length=1, max_length=120)
    category_id: uuid.UUID
    kind: Literal["income", "expense"] | None = None
