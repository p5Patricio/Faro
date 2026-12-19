from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from api.errors import DATABASE_UNAVAILABLE_DETAIL
from api.main import app, get_repository

MARKET_ROUTES = [
    "/api/assets",
    "/api/prices/AAPL",
    "/api/analysis/AAPL",
    "/api/predictions/AAPL",
    "/api/feedback/AAPL",
    "/api/alerts/AAPL",
    "/api/backtests/AAPL",
    "/api/analyst-consensus/AAPL",
    "/api/paper-trading/AAPL",
    "/api/paper-trading-runs/AAPL",
    "/api/heatmap?market=us",
    "/api/markets/overview",
    "/api/risk-profile",
]

TICKER_ROUTES = [
    "/api/prices/BTC-USD",
    "/api/analysis/BTC-USD",
    "/api/predictions/BTC-USD",
    "/api/feedback/BTC-USD",
    "/api/alerts/BTC-USD",
    "/api/backtests/BTC-USD",
    "/api/analyst-consensus/BTC-USD",
    "/api/paper-trading/BTC-USD",
    "/api/paper-trading-runs/BTC-USD",
]


class _RaisingRepository:
    def __getattr__(self, name: str):
        def _fail(*args, **kwargs):
            raise RuntimeError("database unreachable")

        return _fail


class _MissingTickerRepository:
    def get_asset_id(self, ticker: str) -> str:
        raise ValueError("not found")

    def get_asset(self, ticker: str) -> dict:
        raise ValueError("not found")


@pytest.mark.parametrize("path", MARKET_ROUTES)
@pytest.mark.parametrize("repo", [None, _RaisingRepository()], ids=["none", "runtime_error"])
def test_market_routes_return_503_without_synthetic_data(path: str, repo) -> None:
    app.dependency_overrides[get_repository] = lambda: repo
    client = TestClient(app)
    try:
        response = client.get(path)
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["detail"] == DATABASE_UNAVAILABLE_DETAIL


@pytest.mark.parametrize("path", TICKER_ROUTES)
def test_unknown_tickers_return_404_even_for_former_demo_symbols(path: str) -> None:
    app.dependency_overrides[get_repository] = lambda: _MissingTickerRepository()
    client = TestClient(app)
    try:
        response = client.get(path)
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
    assert response.json()["detail"] == "Activo no encontrado"


def test_health_omits_allow_demo_fallback() -> None:
    app.dependency_overrides[get_repository] = lambda: None
    client = TestClient(app)
    try:
        response = client.get("/api/health?include_schema=false")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert "allow_demo_fallback" not in response.json()
