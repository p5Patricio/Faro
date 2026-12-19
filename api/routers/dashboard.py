"""Read-only summary endpoints for the home dashboard, news/sentiment feed,
scheduled-job counter, and Telegram status page (mounted at ``/api`` by
``api/main.py``).

No demo/synthetic fallback: DB errors answer 503 in clear Spanish text; missing
data answers 200 with ``data_sufficient: false`` and a neutral Mexican Spanish
``reason``. Prices and percentages use ``Decimal`` and travel as strings (never float).

Module layout:
- ``api/services/dashboard.py``: pure schedule math, formatting, and response builders.
- ``api/routers/dashboard_common.py``: shared repository, clock, and DB error helpers.
- ``api/routers/dashboard_market.py``: signals, crypto prices, and news endpoints.
- ``api/routers/dashboard_system.py``: scheduled-job and Telegram status endpoints.
"""

from __future__ import annotations

from fastapi import APIRouter

from api.routers.dashboard_common import get_dashboard_repository, get_now
from api.routers.dashboard_market import router as market_router
from api.routers.dashboard_system import router as system_router
from api.schemas import NotificationRuleTogglePayload
from api.services.dashboard import (
    MEXICO_TZ,
    SCHEDULED_JOBS,
    SPARKLINE_LIMIT,
    ScheduledJobSpec,
    compute_next_run_at,
)

router = APIRouter()
router.include_router(market_router)
router.include_router(system_router)

__all__ = [
    "MEXICO_TZ",
    "SCHEDULED_JOBS",
    "SPARKLINE_LIMIT",
    "NotificationRuleTogglePayload",
    "ScheduledJobSpec",
    "compute_next_run_at",
    "get_dashboard_repository",
    "get_now",
    "router",
]
