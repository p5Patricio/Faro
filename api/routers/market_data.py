"""Asset discovery, universe disclosure, price history, and ticker analysis endpoints."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.services.predictions import format_prediction_analysis
from api.services.risk_profile import apply_user_risk_profile_to_prediction
from brain.etf_guide import load_guide
from brain.logic import generate_signals
from collector.local_repository import LocalPostgresRepository
from collector.universe import PRICE_ONLY_ASSET_CLASSES, load_universe_document, universe_disclosure

router = APIRouter()

logger = logging.getLogger("faro.api")

DEFAULT_UNIVERSE_FILE = "config/universe.sp100.json"
INCOMPLETE_UNIVERSE_DISCLOSURE: dict[str, dict[str, str]] = {
    "universe": {"disclosure_status": "incomplete", "reason": "no_universe_snapshot"}
}


@router.get("/assets")
def get_assets(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> list[dict[str, Any]]:
    """List tradable assets, excluding price-only market and heatmap instruments."""
    if repository is None:
        raise database_unavailable()

    try:
        # Market-context instruments (indices, FX, commodities, yields) are not
        # tradable tickers: they live on /api/markets/overview, not in the picker.
        # The Mexican/Canadian heatmap stocks are price-only too (no model).
        return [
            asset
            for asset in repository.get_assets()
            if (asset.get("asset_class") or "").lower() not in PRICE_ONLY_ASSET_CLASSES
        ]
    except RuntimeError as error:
        log_repo_error(error)
        raise database_unavailable() from error


@router.get("/universe")
def get_universe() -> dict[str, Any]:
    """Survivorship-bias disclosure for the S&P 100 universe snapshot. Deliberately
    separate from `GET /api/assets`, which stays a bare `Asset[]` list consumed by
    `ui/src/App.tsx` -- turning that endpoint into an object would be a breaking UI
    change for no benefit (design.md's explicit decision)."""
    try:
        doc = load_universe_document(DEFAULT_UNIVERSE_FILE)
    except (OSError, ValueError) as error:
        logger.warning(
            "universe snapshot unavailable (%s), serving incomplete disclosure: %s",
            DEFAULT_UNIVERSE_FILE,
            error,
        )
        return dict(INCOMPLETE_UNIVERSE_DISCLOSURE)
    return universe_disclosure(doc)


# Read on 2026-12-28; the page was last reviewed by the IRS on 2026-11-23.
ESTATE_TAX = {
    "threshold_usd": 60_000,
    "checked_on": "2026-12-28",
    "source": "https://www.irs.gov/individuals/international-taxpayers/"
              "some-nonresidents-with-us-assets-must-file-estate-tax-returns",
}


@router.get("/etf-guide")
def get_etf_guide() -> dict[str, Any]:
    """What each catalog ETF follows, charges and holds. Reference data, no database."""
    return {**load_guide(), "estate_tax": ESTATE_TAX}


@router.get("/prices/{ticker}")
def get_prices(
    ticker: str,
    limit: int = Query(default=100, ge=1, le=5000),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> list[dict[str, Any]]:
    """Return descending OHLCV price rows for the requested ticker."""
    if repository is None:
        raise database_unavailable()

    try:
        asset_id = repository.get_asset_id(ticker)
        prices = repository.get_prices(asset_id, limit=limit, ascending=False)
        return prices.to_dict(orient="records")
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error


@router.get("/analysis/{ticker}")
def analyze_ticker(
    ticker: str,
    model_name: str | None = Query(default=None),
    model_version: str | None = Query(default=None),
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> dict[str, Any]:
    """Return the latest model prediction analysis or fall back to indicator signals."""
    if repository is None:
        raise database_unavailable()

    try:
        asset = repository.get_asset(ticker)
        asset_id = asset["id"]
        try:
            prediction = repository.get_latest_prediction(
                asset_id=asset_id,
                model_name=model_name,
                model_version=model_version,
            )
        except RuntimeError:
            prediction = None

        if prediction:
            profile = repository.get_risk_profile_for_asset(
                ticker=asset.get("ticker") or ticker,
                asset_class=asset.get("asset_class"),
            )
            if profile:
                prediction = apply_user_risk_profile_to_prediction(prediction, profile)
            return {
                "ticker": ticker.upper(),
                "timestamp": datetime.now(tz=UTC).isoformat(),
                "source": "prediction",
                "analysis": format_prediction_analysis(prediction),
            }

        prices = repository.get_prices(asset_id, limit=100, ascending=False)
        if prices.empty:
            raise HTTPException(status_code=404, detail="No hay precios para analizar")

        return {
            "ticker": ticker.upper(),
            "timestamp": datetime.now(tz=UTC).isoformat(),
            "source": "fallback_indicators",
            "analysis": generate_signals(prices.to_dict(orient="records")),
        }
    except ValueError:
        raise HTTPException(status_code=404, detail="Activo no encontrado") from None
    except RuntimeError as error:
        log_repo_error(error, ticker=ticker)
        raise database_unavailable() from error
