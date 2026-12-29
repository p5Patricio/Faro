"""Company card at ``GET /api/company/{ticker}``: price against earnings, quality against peers.

Only US companies of the S&P 100 have filings loaded. Nothing is stored and nothing is a
recommendation; the math and its limits live in ``brain/company_card.py``.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from api.dependencies import get_repository
from api.errors import database_unavailable, log_repo_error
from api.routers.heatmap import SECTOR_BY_TICKER
from brain.company_card import describe, peer_medians, quality_and_price, traits
from brain.fundamental_factors import compute_factors_as_of
from collector.company_repository import CompanyRepository
from collector.local_repository import LocalPostgresRepository

router = APIRouter()

CONCEPTS = (
    "NetIncomeLoss", "ProfitLoss", "StockholdersEquity", "LongTermDebt", "LongTermDebtNoncurrent",
    "WeightedAverageNumberOfDilutedSharesOutstanding",
)
FACTS_WINDOW = timedelta(days=800)  # last annual report plus the quarters it is compared with
MARKET_CAP_WINDOW = timedelta(days=10)
NO_DATA = (
    "Solo hay estados financieros de las empresas de EE. UU. del S&P 100. Para emisoras mexicanas, FIBRAs, ETFs y "
    "cripto no hay una fuente cargada."
)
NOTE = (
    "Informativo, no es una recomendación. La utilidad viene de los reportes a la SEC y el valor de la empresa de "
    "Yahoo Finance. El P/U puede diferir unos puntos del de otros sitios, sobre todo en bancos, porque no resta los "
    "dividendos preferentes."
)


def get_company_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> CompanyRepository:
    if repository is None:
        raise database_unavailable()
    return CompanyRepository(pool=repository.pool, connection=repository.connection)


def describe_companies(
    repository: CompanyRepository, extra: set[str], today: date
) -> tuple[dict[str, dict[str, list[Any]]], dict[str, tuple[date, Decimal]], dict[str, dict[str, Any]]]:
    """(filings, market values, figures) of the S&P 100 and ``extra``. The Simulator uses it too,
    so both screens show the same numbers."""
    tickers = sorted(extra | set(SECTOR_BY_TICKER))
    facts = repository.facts_since(tickers, CONCEPTS, today - FACTS_WINDOW)
    caps = repository.market_caps_since(tickers, today - MARKET_CAP_WINDOW)
    figures = {
        key: describe(facts.get(key, {}), caps[key][1] if key in caps else None, SECTOR_BY_TICKER.get(key), today)
        for key in tickers
    }
    return facts, caps, figures


@router.get("/company/{ticker}")
def get_company(ticker: str, repository: CompanyRepository = Depends(get_company_repository)) -> dict[str, Any]:
    ticker = ticker.strip().upper()
    if ticker not in SECTOR_BY_TICKER:
        return {"ticker": ticker, "available": False, "reason": NO_DATA}
    today = date.today()
    try:
        facts, caps, peers = describe_companies(repository, set(), today)
        close = repository.latest_closes([ticker]).get(ticker)
        dividends = repository.trailing_dividends([ticker], today - timedelta(days=365))
        score = None
        if ticker in facts:
            own = repository.get_fundamental_facts(repository.get_asset_id(ticker))
            score = compute_factors_as_of(own, None, today)["piotroski_f_score"]
    except (RuntimeError, ValueError) as error:
        log_repo_error(error)
        raise HTTPException(status_code=503, detail="No se pudo calcular la ficha de la empresa") from None

    dividend_yield = None
    if close and close[1] > 0 and dividends is not None:
        # No dividend row in twelve months means it paid nothing, not that the data is missing.
        dividend_yield = round(float(dividends.get(ticker, 0) / close[1]) * 100, 2)
    company = peers[ticker] = describe(
        facts.get(ticker, {}), caps[ticker][1] if ticker in caps else None, SECTOR_BY_TICKER[ticker], today,
        piotroski=None if score is None or math.isnan(score) else score, dividend_yield=dividend_yield,
    )
    if company["income"] is None:
        return {"ticker": ticker, "available": False,
                "reason": "No hay reportes recientes a la SEC guardados de esta empresa."}
    medians = peer_medians(ticker, peers)
    income = company.pop("income")
    return {
        "ticker": ticker, "available": True, **company,
        "income": {**income, "value": int(income["value"])},
        "price": {"value": str(close[1]), "day": close[0]} if close else None,
        "market_cap": {"value": int(caps[ticker][1]), "day": caps[ticker][0]} if ticker in caps else None,
        # Price / P/E: earnings per share in today's shares, also right after a split.
        "eps": round(float(close[1]) / company["pe"], 2) if close and company["pe"] else None,
        "medians": medians, "position": quality_and_price(company, medians), "traits": traits(company, medians),
        "note": NOTE,
    }
