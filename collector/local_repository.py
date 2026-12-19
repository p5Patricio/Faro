"""Public facade composing domain mixins from ``collector.repositories``.

Preserves the historical ``collector.local_repository`` import surface so
callers across ``api/``, ``brain/``, ``collector/``, ``ops/``, and ``tests/``
keep importing ``LocalPostgresRepository`` and its companion types unchanged.
"""

from __future__ import annotations

from collector.repositories.base import (
    _LIQUIDITY_PROBE_ATTR as _LIQUIDITY_PROBE_ATTR,
)
from collector.repositories.base import (
    LEDGER_TIMEZONE,
    LocalPostgresConfig,
    LocalPostgresError,
    LocalPostgresRecordNotFound,
    PendingOccurrenceConflict,
    _RepositoryBase,
    validate_order_direction,
)
from collector.repositories.base import (
    _json_safe as _json_safe,
)
from collector.repositories.base import (
    _json_value as _json_value,
)
from collector.repositories.base import (
    _timestamp_or_none as _timestamp_or_none,
)
from collector.repositories.base import (
    _UUIDStrLoader as _UUIDStrLoader,
)
from collector.repositories.base import (
    logger as logger,
)
from collector.repositories.finance_categorization import FinanceCategorizationMixin
from collector.repositories.finance_ledger import FinanceLedgerMixin
from collector.repositories.finance_planning import FinancePlanningMixin
from collector.repositories.finance_recurring_bills import FinanceRecurringBillsMixin
from collector.repositories.fundamentals import (
    ANALYST_CONSENSUS_COLUMNS,
    ANALYST_CONSENSUS_KEY,
    FUNDAMENTAL_FACT_COLUMNS,
    FUNDAMENTAL_FACT_KEY,
    FundamentalsMixin,
)
from collector.repositories.ingestion import IngestionMixin
from collector.repositories.market_data import MarketDataMixin
from collector.repositories.models import ModelsMixin
from collector.repositories.notifications import NotificationsMixin
from collector.repositories.paper_trading import PaperTradingMixin
from collector.repositories.risk_profiles import RiskProfilesMixin


class LocalPostgresRepository(
    MarketDataMixin,
    FundamentalsMixin,
    ModelsMixin,
    PaperTradingMixin,
    RiskProfilesMixin,
    NotificationsMixin,
    IngestionMixin,
    FinanceLedgerMixin,
    FinanceCategorizationMixin,
    FinancePlanningMixin,
    FinanceRecurringBillsMixin,
    _RepositoryBase,
):
    """Thin psycopg3 repository facade for the local Postgres database.

    Accepts either a ``pool`` (production/collector/brain usage) or an
    injected ``connection`` (test usage: the caller manages
    ``BEGIN``/``ROLLBACK`` around the connection for isolation).
    """


__all__ = [
    "ANALYST_CONSENSUS_COLUMNS",
    "ANALYST_CONSENSUS_KEY",
    "FUNDAMENTAL_FACT_COLUMNS",
    "FUNDAMENTAL_FACT_KEY",
    "LEDGER_TIMEZONE",
    "LocalPostgresConfig",
    "LocalPostgresError",
    "LocalPostgresRecordNotFound",
    "LocalPostgresRepository",
    "PendingOccurrenceConflict",
    "validate_order_direction",
]
