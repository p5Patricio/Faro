"""Structural regression checks for the refactored Faro API route table."""

from __future__ import annotations

import subprocess
import sys

from fastapi import APIRouter

from api.main import app
from api.routers import dashboard, finance

EXPECTED_ROUTES: set[tuple[str, str]] = {
    ("GET", "/"),
    ("GET", "/api/ai/status"),
    ("GET", "/api/ai/news-digest"),
    ("GET", "/api/ai/daily-analysis"),
    ("GET", "/api/ai/scorecard"),
    ("GET", "/api/ai/local-news"),
    ("POST", "/api/ai/local-news"),
    ("DELETE", "/api/ai/local-news"),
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
    ("GET", "/api/finance/category-rules"),
    ("GET", "/api/finance/goals"),
    ("GET", "/api/finance/net-worth"),
    ("GET", "/api/finance/recurring-bills"),
    ("GET", "/api/finance/spaces"),
    ("GET", "/api/finance/summary"),
    ("GET", "/api/finance/transactions"),
    ("GET", "/api/finance/trend"),
    ("GET", "/api/health"),
    ("GET", "/api/company/{ticker}"),
    ("GET", "/api/etf-guide"),
    ("GET", "/api/heatmap"),
    ("GET", "/api/investments/accounts"),
    ("GET", "/api/investments/positions"),
    ("GET", "/api/investments/retentions"),
    ("GET", "/api/investments/transactions"),
    ("GET", "/api/investments/worksheet"),
    ("GET", "/api/bot-lab/costs"),
    ("POST", "/api/bot-lab/run"),
    ("GET", "/api/simulator/portfolios"),
    ("GET", "/api/simulator/portfolios/{portfolio_id}"),
    ("GET", "/api/simulator/portfolios/{portfolio_id}/projection"),
    ("GET", "/api/simulator/portfolios/{portfolio_id}/valuation"),
    ("POST", "/api/simulator/dosing"),
    ("POST", "/api/simulator/portfolios"),
    ("POST", "/api/simulator/portfolios/{portfolio_id}/trades"),
    ("DELETE", "/api/simulator/portfolios/{portfolio_id}"),
    ("DELETE", "/api/simulator/portfolios/{portfolio_id}/trades/{trade_id}"),
    ("GET", "/api/macro/countries"),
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
    ("POST", "/api/finance/categorize"),
    ("GET", "/api/finance/category-suggestions"),
    ("POST", "/api/finance/category-suggestions"),
    ("DELETE", "/api/finance/category-suggestions"),
    ("PUT", "/api/finance/budgets"),
    ("PUT", "/api/finance/category-rules"),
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
    ("GET", "/api/journal/decisions"),
    ("POST", "/api/journal/decisions"),
    ("DELETE", "/api/journal/decisions/{decision_id}"),
    ("POST", "/api/finance/crisis"),
    ("POST", "/api/finance/compound"),
    ("POST", "/api/finance/fiscal-discrepancy"),
    ("GET", "/api/finance/personal-inflation"),
    ("GET", "/api/finance/tax-calendar"),
    ("POST", "/api/finance/deductions"),
    ("GET", "/api/investments/performance"),
    ("PUT", "/api/investments/manual-prices"),
    ("GET", "/api/investments/plan"),
    ("PUT", "/api/investments/plan"),
}


def test_route_table_is_unchanged() -> None:
    # Read the OpenAPI schema: FastAPI >= 0.143 keeps included routers nested in
    # app.routes, so walking APIRoute instances no longer sees every route.
    http_methods = {"get", "put", "post", "delete", "patch"}
    actual = {
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
        if method in http_methods
    }
    assert actual == EXPECTED_ROUTES


def test_refactored_routers_and_pure_services() -> None:
    assert isinstance(finance.router, APIRouter)
    assert isinstance(dashboard.router, APIRouter)
    check = (
        "import sys; "
        "import api.services.finance, api.services.dashboard; "
        "assert 'fastapi' not in sys.modules"
    )
    result = subprocess.run([sys.executable, "-c", check], capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stderr
