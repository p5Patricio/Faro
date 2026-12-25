"""Structural regression checks for the refactored ``LocalPostgresRepository``."""

from __future__ import annotations

import inspect

import pytest
from psycopg import sql

import collector.local_repository as local_repository
from collector.local_repository import LocalPostgresRepository, validate_order_direction

EXPECTED_PUBLIC_METHODS: set[str] = {
    "create_backtest",
    "create_finance_account",
    "create_model_run",
    "create_paper_trading_run",
    "get_active_notification_rules",
    "get_asset",
    "get_asset_id",
    "get_asset_identifiers",
    "get_assets",
    "daily_closes",
    "get_backtests",
    "get_default_risk_profile",
    "get_features",
    "apply_category_rules",
    "count_uncategorized",
    "finance_category_exists",
    "finance_category_rules_available",
    "finance_trend",
    "list_category_rules",
    "list_uncategorized",
    "upsert_category_rule",
    "get_finance_account",
    "get_finance_accounts",
    "get_finance_budgets",
    "get_finance_categories",
    "get_finance_goals",
    "get_finance_net_worth_snapshots",
    "get_finance_recurring_bills",
    "get_finance_space",
    "get_finance_spaces",
    "finance_spaces_available",
    "get_finance_sync_cursor",
    "get_finance_transaction_by_client_id",
    "get_finance_transactions",
    "get_fundamental_facts",
    "get_labels",
    "get_last_notification_fired_at",
    "get_latest_analyst_consensus",
    "get_latest_market_caps",
    "get_latest_prediction",
    "get_latest_price_pairs",
    "get_latest_price_timestamps",
    "get_model_run",
    "get_model_runs",
    "get_or_create_asset",
    "get_paper_trading_runs",
    "get_prediction_feedback",
    "get_prices",
    "get_recent_ingestion_runs",
    "get_risk_profile_for_asset",
    "get_scoped_risk_profile",
    "insert_asset_market_cap",
    "insert_backtest_trades",
    "insert_dividends",
    "insert_finance_sync_batch",
    "insert_ingestion_run",
    "insert_notification",
    "insert_paper_trading_events",
    "net_worth_liquidity_flags_available",
    "notification_already_sent",
    "relation_exists",
    "resolve_asset_by_identifier",
    "update_model_run_artifact_uri",
    "upsert_analyst_consensus_snapshot",
    "upsert_asset_identifiers",
    "upsert_default_risk_profile",
    "upsert_features",
    "upsert_finance_budget",
    "upsert_finance_goal",
    "upsert_finance_net_worth_snapshot",
    "upsert_finance_recurring_bill",
    "upsert_finance_recurring_bill_payment",
    "upsert_finance_transaction",
    "upsert_finance_transactions",
    "upsert_fundamental_facts",
    "upsert_labels",
    "upsert_predictions",
    "upsert_prices",
    "upsert_risk_profile",
}

EXPECTED_REEXPORTS: tuple[str, ...] = (
    "LocalPostgresRepository",
    "LocalPostgresConfig",
    "LocalPostgresError",
    "LocalPostgresRecordNotFound",
    "PendingOccurrenceConflict",
    "LEDGER_TIMEZONE",
    "FUNDAMENTAL_FACT_COLUMNS",
    "FUNDAMENTAL_FACT_KEY",
    "ANALYST_CONSENSUS_COLUMNS",
    "ANALYST_CONSENSUS_KEY",
    "_LIQUIDITY_PROBE_ATTR",
    "_UUIDStrLoader",
    "validate_order_direction",
)


def test_local_postgres_repository_public_methods_unchanged() -> None:
    actual = {
        name
        for name, _ in inspect.getmembers(LocalPostgresRepository, predicate=inspect.isfunction)
        if not name.startswith("_")
    }
    assert actual == EXPECTED_PUBLIC_METHODS


def test_local_repository_facade_reexports() -> None:
    for symbol in EXPECTED_REEXPORTS:
        assert hasattr(local_repository, symbol), f"missing re-export: {symbol}"


@pytest.mark.parametrize("direction", ["ASC", "DESC"])
def test_validate_order_direction_accepts_asc_and_desc(direction: str) -> None:
    assert validate_order_direction(direction) == sql.SQL(direction)


@pytest.mark.parametrize("direction", ["asc", "desc", "ASC; DROP TABLE assets", "", "RANDOM"])
def test_validate_order_direction_rejects_invalid(direction: str) -> None:
    with pytest.raises(ValueError, match="Invalid SQL order direction"):
        validate_order_direction(direction)
