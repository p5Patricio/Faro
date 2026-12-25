"""Personal finance dashboard API (mounted at ``/api/finance`` by ``api/main.py``).

No demo-data fallback here: every route requires a live repository and returns
503 (Spanish ``detail``) when the database is unavailable.

Sub-routers are mounted in exact original order:
transactions (+ categories/accounts), budgets, net worth, recurring bills,
goals, and summary.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter

from api.routers.finance.budgets import router as budgets_router
from api.routers.finance.categorization import router as categorization_router
from api.routers.finance.goals import router as goals_router
from api.routers.finance.insights import router as insights_router
from api.routers.finance.net_worth import router as net_worth_router
from api.routers.finance.recurring_bills import router as recurring_bills_router
from api.routers.finance.suggestions import router as suggestions_router
from api.routers.finance.summary import router as summary_router
from api.routers.finance.taxes import router as taxes_router
from api.routers.finance.transactions import router as transactions_router
from api.schemas import (
    FinanceBudgetPayload,
    FinanceGoalPayload,
    FinanceNetWorthItemPayload,
    FinanceNetWorthSnapshotPayload,
    FinanceRecurringBillPayload,
    FinanceRecurringBillPaymentPayload,
    FinanceTransactionPayload,
)


def _today() -> date:
    """The machine-local calendar date every "due today / overdue" decision
    is made against. One seam so tests can pin the clock."""
    return date.today()


router = APIRouter()
router.include_router(transactions_router)
router.include_router(budgets_router)
router.include_router(net_worth_router)
router.include_router(recurring_bills_router)
router.include_router(goals_router)
router.include_router(summary_router)
router.include_router(categorization_router)
router.include_router(suggestions_router)
router.include_router(insights_router)
router.include_router(taxes_router)

__all__ = [
    "FinanceBudgetPayload",
    "FinanceGoalPayload",
    "FinanceNetWorthItemPayload",
    "FinanceNetWorthSnapshotPayload",
    "FinanceRecurringBillPayload",
    "FinanceRecurringBillPaymentPayload",
    "FinanceTransactionPayload",
    "_today",
    "router",
]
