"""Bot lab API (mounted at ``/api/bot-lab`` by ``api/main.py``).

Replays rule-based bots over the stored daily closes with each broker's published
rates (``brain/botlab/engine.py``, ``brain/trading_costs.py``). Nothing is stored and no
order is ever sent anywhere. No demo data: 503 when the database is unavailable.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from api.dependencies import get_repository
from brain.botlab.engine import LabConfig, LabData, LabError, run_lab, usable
from brain.simulator.valuation import PriceSeries
from brain.trading_costs import BROKERS, VERIFIED_ON, yearly_buying_cost
from collector.local_repository import LocalPostgresRepository
from collector.simulator_repository import SimulatorRepository

router = APIRouter()

FX_TICKER = "MXN=X"
_UNAVAILABLE = "Base de datos no disponible para el laboratorio de bots"
DISCLAIMER = (
    "Simulación informativa con precios de cierre reales; no envía órdenes ni es una recomendación. Incluye "
    "comisiones, deslizamiento supuesto de 0.05% por orden y dividendos antes de impuestos, que se reinvierten "
    "cuando la comisión no pasa de 1%. No incluye impuestos, el costo de retirar el dinero ni el diferencial "
    "cambiario de GBM, que no encontramos publicado. Elegir hoy activos que ya sabes que subieron mejora "
    "cualquier resultado."
)
COSTS_NOTE = (
    "Costo anual de depositar pesos y comprar cada vez, con las tarifas publicadas del primer nivel de volumen. "
    "Interactive Brokers puede sumar IVA. No incluye impuestos ni el diferencial entre compra y venta."
)

Ticker = Annotated[str, Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9 .^=-]+$")]


class RunPayload(BaseModel):
    tickers: list[Ticker] = Field(min_length=1, max_length=10)
    strategy: Literal["trend", "momentum", "rebalance", "model"]
    broker: Literal["gbm", "ibkr", "alpaca", "bitso"]
    capital_cents: int = Field(ge=100_000, le=10_000_000_000)
    start: date = Field(ge=date(2000, 1, 1))
    frequency: Literal["weekly", "monthly"] = "monthly"


def get_lab_repository(repository: LocalPostgresRepository | None = Depends(get_repository)) -> SimulatorRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE)
    return SimulatorRepository(pool=repository.pool, connection=repository.connection)


@router.get("/costs")
def compare_costs(
    amount_cents: int = Query(ge=10_000, le=10_000_000_000),
    purchases: int = Query(12, ge=1, le=260),
    market: Literal["us", "mx"] = "us",
    repository: SimulatorRepository = Depends(get_lab_repository),
):
    try:
        latest = repository.latest_closes([FX_TICKER]).get(FX_TICKER)
    except RuntimeError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
    if latest is None:
        raise HTTPException(status_code=503, detail="No hay tipo de cambio guardado para comparar costos.")
    fx_date, fx = latest
    amount = Decimal(amount_cents) / 100
    items: list[dict[str, Any]] = []
    for broker in BROKERS.values():
        if market not in broker.markets:
            continue
        cost = yearly_buying_cost(broker.key, market, amount, purchases, fx)
        items.append({
            "broker": broker.key, "label": broker.label, "has_api": broker.has_api, "fees": broker.fees,
            "residents": broker.residents, "sources": broker.sources, "yearly_cents": round(cost * 100),
            "pct": round(float(cost / (amount * purchases)) * 100, 2),
        })
    items.sort(key=lambda item: item["yearly_cents"])
    return {"items": items, "fx": str(fx), "fx_date": fx_date, "verified_on": VERIFIED_ON, "note": COSTS_NOTE}


@router.post("/run")
def run(payload: RunPayload, repository: SimulatorRepository = Depends(get_lab_repository)):
    tickers = sorted({ticker.strip().upper() for ticker in payload.tickers if ticker.strip()})
    if not tickers:
        raise HTTPException(status_code=422, detail="Escribe al menos una clave.")
    if payload.strategy == "momentum" and len(tickers) < 2:
        raise HTTPException(status_code=422, detail="Esta estrategia compara activos: escribe al menos dos claves.")
    config = LabConfig(strategy=payload.strategy, broker=payload.broker, frequency=payload.frequency,
                       capital=Decimal(payload.capital_cents) / 100)
    try:
        closes = {key: usable(rows) for key, rows in repository.daily_closes([*tickers, FX_TICKER]).items()}
        fx: PriceSeries = closes.pop(FX_TICKER)
        missing = [ticker for ticker in tickers if not closes[ticker]]
        if missing:
            raise LabError(f"No hay precios guardados de {', '.join(missing)}.")
        data = LabData(
            prices=closes, fx=fx, dividends=repository.dividend_history(tickers),
            signals=repository.live_signals(tickers) if payload.strategy == "model" else {},
        )
        return {**run_lab(config, data, payload.start), "disclaimer": DISCLAIMER}
    except LabError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
