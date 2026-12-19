"""Structural regression checks for the refactored Faro API route table."""

from __future__ import annotations

from fastapi.routing import APIRoute

from api.main import app

EXPECTED_ROUTES: set[tuple[str, str]] = {
    ("GET", "/"),
    ("GET", "/api/ai/status"),
    ("GET", "/api/alerts/{ticker}"),
    ("GET", "/api/analysis/{ticker}"),
    ("GET", "/api/analyst-consensus/{ticker}"),
    ("GET", "/api/assets"),
    ("GET", "/api/backtests/{ticker}"),
    ("GET", "/api/dashboard/crypto"),
    ("GET", "/api/dashboard/signals"),
    ("GET", "/api/feedback/{ticker}"),
    ("GET", "/api/finance/accounts"),
    ("GET", "/api/finance/budgets"),
    ("GET", "/api/finance/categories"),
    ("GET", "/api/finance/cfdi"),
    ("GET", "/api/finance/goals"),
    ("GET", "/api/finance/net-worth"),
    ("GET", "/api/finance/recurring-bills"),
    ("GET", "/api/finance/summary"),
    ("GET", "/api/finance/transactions"),
    ("GET", "/api/health"),
    ("GET", "/api/heatmap"),
    ("GET", "/api/investments/accounts"),
    ("GET", "/api/investments/positions"),
    ("GET", "/api/investments/retentions"),
    ("GET", "/api/investments/transactions"),
    ("GET", "/api/investments/worksheet"),
    ("GET", "/api/macro/overview"),
    ("GET", "/api/markets/overview"),
    ("GET", "/api/news"),
    ("GET", "/api/paper-trading-runs/{ticker}"),
    ("GET", "/api/paper-trading/{ticker}"),
    ("GET", "/api/predictions/{ticker}"),
    ("GET", "/api/prices/{ticker}"),
    ("GET", "/api/risk-profile"),
    ("GET", "/api/system/jobs"),
    ("GET", "/api/telegram/status"),
    ("GET", "/api/universe"),
    ("PUT", "/api/finance/budgets"),
    ("PUT", "/api/finance/cfdi"),
    ("PUT", "/api/finance/goals"),
    ("PUT", "/api/finance/net-worth"),
    ("PUT", "/api/finance/recurring-bills"),
    ("PUT", "/api/finance/recurring-bills/payments"),
    ("PUT", "/api/finance/transactions"),
    ("PUT", "/api/investments/accounts"),
    ("PUT", "/api/investments/retentions"),
    ("PUT", "/api/investments/transactions"),
    ("PUT", "/api/risk-profile"),
    ("PUT", "/api/telegram/rules/{rule_id}"),
}


def test_route_table_is_unchanged() -> None:
    actual = {
        (method, route.path)
        for route in app.routes
        if isinstance(route, APIRoute)
        for method in (route.methods or set())
    }
    assert actual == EXPECTED_ROUTES
