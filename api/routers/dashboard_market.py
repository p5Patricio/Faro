"""Home dashboard signals, crypto prices, and news sentiment endpoints."""

from __future__ import annotations

import os
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query

from api.routers.dashboard_common import get_dashboard_repository, run_db
from api.services.dashboard import (
    SPARKLINE_LIMIT,
    build_crypto_response,
    build_news_response,
    build_signals_response,
)
from collector.dashboard_repository import DashboardRepository

router = APIRouter()


@router.get("/dashboard/signals")
def get_dashboard_signals(
    limit: int = Query(default=5, ge=1, le=50),
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    rows, licenses = run_db(
        repository,
        endpoint="get_dashboard_signals",
        subject="las señales de predicción",
        action=lambda repo: (repo.get_latest_predictions(), repo.get_signal_licenses()),
    )
    return build_signals_response(rows, licenses, limit=limit, now=datetime.now(tz=UTC))


@router.get("/dashboard/crypto")
def get_dashboard_crypto(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    series_list = run_db(
        repository,
        endpoint="get_dashboard_crypto",
        subject="los precios de criptomonedas",
        action=lambda repo: repo.get_crypto_price_series(sparkline_limit=SPARKLINE_LIMIT),
    )
    return build_crypto_response(series_list, now=datetime.now(tz=UTC))


@router.get("/news")
def get_news(
    limit: int = Query(default=20, ge=1, le=100),
    ticker: str | None = Query(default=None),
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    normalized_ticker = ticker.strip().upper() if ticker and ticker.strip() else None
    fetch_limit = min(limit * 4, 400)
    rows, sentiment_summary, table_has_rows = run_db(
        repository,
        endpoint="get_news",
        subject="las noticias",
        action=lambda repo: repo.get_recent_news(limit=fetch_limit, ticker=normalized_ticker),
    )
    # Presence check only -- never echo the API key value.
    finnhub_configured = bool((os.getenv("FINNHUB_API_KEY") or "").strip())
    return build_news_response(
        rows,
        sentiment_summary,
        table_has_rows=table_has_rows,
        normalized_ticker=normalized_ticker,
        finnhub_configured=finnhub_configured,
        now=datetime.now(tz=UTC),
        limit=limit,
    )
