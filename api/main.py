"""FastAPI application wiring, middleware configuration, and router registration for the Faro API."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api.dependencies import APP_CONFIG, close_pool, get_app_config, get_repository, init_pool
from api.errors import validation_error_response
from api.rate_limit import FixedWindowRateLimiter, client_key_for
from api.routers.ai import router as ai_router
from api.routers.backtests import router as backtests_router
from api.routers.bot_lab import router as bot_lab_router
from api.routers.cfdi import router as cfdi_router
from api.routers.company import router as company_router
from api.routers.dashboard import router as dashboard_router
from api.routers.finance import router as finance_router
from api.routers.health import router as health_router
from api.routers.heatmap import router as heatmap_router
from api.routers.investments import router as investments_router
from api.routers.journal import router as journal_router
from api.routers.local_news import router as local_news_router
from api.routers.macro import router as macro_router
from api.routers.market_data import DEFAULT_UNIVERSE_FILE, get_universe
from api.routers.market_data import router as market_data_router
from api.routers.markets import router as markets_router
from api.routers.paper_trading import router as paper_trading_router
from api.routers.predictions import get_operational_alerts
from api.routers.predictions import router as predictions_router
from api.routers.retentions import router as retentions_router
from api.routers.risk_profile import router as risk_profile_router
from api.routers.simulator import router as simulator_router

logger = logging.getLogger("faro.api")

_RATE_LIMITER = FixedWindowRateLimiter(APP_CONFIG.rate_limit_per_minute)
_RATE_LIMIT_EXEMPT_PATHS = {"/", "/api/health"}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Open the shared database pool on startup and close it on shutdown."""
    init_pool()
    yield
    close_pool()


app = FastAPI(title="Faro API", version="0.2.0", lifespan=lifespan)
app.exception_handler(RequestValidationError)(validation_error_response)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(APP_CONFIG.cors_origins),
    allow_credentials=APP_CONFIG.cors_allow_credentials,
    allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)
# Added after CORS so it runs first (Starlette wraps middleware outside-in).
app.add_middleware(TrustedHostMiddleware, allowed_hosts=APP_CONFIG.trusted_hosts)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    """Apply fixed-window rate limiting to non-exempt API routes."""
    if (
        APP_CONFIG.rate_limiting_enabled
        and request.method != "OPTIONS"
        and request.url.path not in _RATE_LIMIT_EXEMPT_PATHS
        and request.url.path.startswith("/api/")
    ):
        key = client_key_for(
            forwarded_for=request.headers.get("x-forwarded-for") if APP_CONFIG.trust_proxy else None,
            client_host=request.client.host if request.client else None,
        )
        decision = _RATE_LIMITER.check(key)
        if not decision.allowed:
            logger.warning("rate limit hit: client=%s path=%s", key, request.url.path)
            return JSONResponse(
                status_code=429,
                content={"detail": "Demasiadas solicitudes; intenta de nuevo en un momento."},
                headers={"Retry-After": str(decision.retry_after)},
            )
    return await call_next(request)


app.include_router(finance_router, prefix="/api/finance")
app.include_router(heatmap_router, prefix="/api")
app.include_router(company_router, prefix="/api")
app.include_router(markets_router, prefix="/api")
app.include_router(macro_router, prefix="/api")
app.include_router(investments_router, prefix="/api/investments")
app.include_router(simulator_router, prefix="/api/simulator")
app.include_router(bot_lab_router, prefix="/api/bot-lab")
app.include_router(journal_router, prefix="/api/journal")
app.include_router(cfdi_router, prefix="/api/finance/cfdi")
app.include_router(retentions_router, prefix="/api/investments/retentions")
app.include_router(dashboard_router, prefix="/api")
app.include_router(ai_router, prefix="/api/ai")
app.include_router(local_news_router, prefix="/api/ai")

app.include_router(health_router)
app.include_router(market_data_router, prefix="/api")
app.include_router(predictions_router, prefix="/api")
app.include_router(backtests_router, prefix="/api")
app.include_router(paper_trading_router, prefix="/api")
app.include_router(risk_profile_router, prefix="/api")

__all__ = [
    "APP_CONFIG",
    "DEFAULT_UNIVERSE_FILE",
    "_RATE_LIMITER",
    "app",
    "get_app_config",
    "get_operational_alerts",
    "get_repository",
    "get_universe",
]


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
