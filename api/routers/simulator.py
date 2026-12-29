"""Simulator API (mounted at ``/api/simulator`` by ``api/main.py``).

Hypothetical portfolios priced with real daily closes and compared with the
same money in the S&P 500 and the IPC (``brain/simulator/valuation.py``).
They never touch the real investment ledger. No demo data: an unreachable
database, or one without ``db/migrations/0022_simulator.sql``, answers 503.
Informational only: a simulation is not a forecast or advice.
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from decimal import Decimal
from statistics import median
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from api.dependencies import get_repository
from api.routers.company import describe_companies
from brain.botlab.engine import usable
from brain.finance.currency import BIGINT_MAX
from brain.simulator.dosing import DosingConfig, DosingError, compare
from brain.simulator.projection import MIN_HISTORY_DAYS, mix_returns, project
from brain.simulator.valuation import SimTrade, SimulationError, currency_for, format_quantity, simulate
from collector.company_repository import CompanyRepository
from collector.local_repository import LocalPostgresRepository
from collector.simulator_repository import SimulatorRepository

router = APIRouter()

BENCHMARKS = ("^GSPC", "^MXX")
DISCLAIMER = (
    "Simulación informativa con precios de cierre reales: no es una predicción ni una recomendación "
    "de inversión. Incluye los dividendos en efectivo (sin reinvertir y antes de impuestos); los índices de "
    "comparación no los incluyen. No incluye impuestos."
)
_MISSING_MIGRATION = "El simulador no está disponible: falta aplicar la migración 0022."
_UNAVAILABLE = "Base de datos no disponible para el simulador"


class PortfolioPayload(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    notes: str | None = Field(default=None, max_length=1000)


class TradePayload(BaseModel):
    ticker: str = Field(min_length=1, max_length=32)
    side: Literal["buy", "sell"] = "buy"
    trade_date: date = Field(ge=date(2000, 1, 1))
    quantity: Decimal = Field(gt=0, max_digits=28, decimal_places=10)
    fee_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)


def get_simulator_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> CompanyRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE)
    simulator = CompanyRepository(pool=repository.pool, connection=repository.connection)
    try:
        ready = simulator.tables_exist()
    except RuntimeError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
    if not ready:
        raise HTTPException(status_code=503, detail=_MISSING_MIGRATION)
    return simulator


def _require_portfolio(repository: SimulatorRepository, portfolio_id: uuid.UUID) -> dict:
    portfolio = repository.get_portfolio(str(portfolio_id))
    if portfolio is None:
        raise HTTPException(status_code=404, detail="La simulación indicada no existe.")
    return portfolio


def _sim_trades(rows: list[dict]) -> list[SimTrade]:
    return [
        SimTrade(ticker=row["ticker"], side=row["side"], trade_date=row["trade_date"],
                 quantity=row["quantity"], fee_cents=row["fee_cents"])
        for row in rows
    ]


def _run(repository: SimulatorRepository, trades: list[SimTrade]) -> dict:
    tickers = sorted({trade.ticker for trade in trades})
    closes = repository.daily_closes([*tickers, *BENCHMARKS, "MXN=X"])
    fx = closes.pop("MXN=X")
    benchmarks = {name: closes.pop(name) for name in BENCHMARKS}
    return simulate(trades, closes, fx, benchmarks, repository.dividend_history(tickers))


@router.get("/portfolios")
def list_portfolios(repository: SimulatorRepository = Depends(get_simulator_repository)):
    try:
        return repository.list_portfolios()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las simulaciones") from None


@router.post("/portfolios", status_code=201)
def create_portfolio(payload: PortfolioPayload, repository: SimulatorRepository = Depends(get_simulator_repository)):
    try:
        created = repository.create_portfolio(payload.name.strip(), payload.notes)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la simulación") from None
    if created is None:
        raise HTTPException(status_code=409, detail="Ya existe una simulación con ese nombre.")
    return created


@router.delete("/portfolios/{portfolio_id}", status_code=204)
def delete_portfolio(portfolio_id: uuid.UUID, repository: SimulatorRepository = Depends(get_simulator_repository)):
    if not repository.delete_portfolio(str(portfolio_id)):
        raise HTTPException(status_code=404, detail="La simulación indicada no existe.")


@router.get("/portfolios/{portfolio_id}")
def get_portfolio(portfolio_id: uuid.UUID, repository: SimulatorRepository = Depends(get_simulator_repository)):
    portfolio = _require_portfolio(repository, portfolio_id)
    try:
        rows = repository.get_trades(str(portfolio_id))
        result = _run(repository, _sim_trades(rows))
    except SimulationError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular la simulación") from None
    trades = [{**row, "quantity": format_quantity(row["quantity"])} for row in rows]
    return {"portfolio": portfolio, "trades": trades, **result, "disclaimer": DISCLAIMER}


PROJECTION_NOTE = (
    "Rango posible, no predicción: repite al azar bloques de rendimientos diarios reales de tu mezcla actual. "
    "El pasado no garantiza el futuro; no incluye aportaciones nuevas, dividendos ni impuestos."
)


@router.get("/portfolios/{portfolio_id}/projection")
def get_projection(
    portfolio_id: uuid.UUID,
    years: int = Query(3, ge=1, le=10),
    repository: SimulatorRepository = Depends(get_simulator_repository),
):
    _require_portfolio(repository, portfolio_id)
    try:
        trades = _sim_trades(repository.get_trades(str(portfolio_id)))
        result = _run(repository, trades)
        positions = [p for p in result["positions"] if p["value_cents"] > 0]
        closes = repository.daily_closes([*(p["ticker"] for p in positions), "MXN=X"])
    except SimulationError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular el rango") from None
    base = {"years": years, "note": PROJECTION_NOTE}
    if not positions:
        return {**base, "data_sufficient": False, "reason": "La simulación no tiene posiciones abiertas."}
    fx = closes.pop("MXN=X")
    returns, since = mix_returns(positions, closes, fx)
    if len(returns) < MIN_HISTORY_DAYS:
        return {**base, "data_sufficient": False,
                "reason": f"Hace falta al menos {MIN_HISTORY_DAYS} días de precios en común; hay {len(returns)}."}
    value = result["summary"]["value_cents"]
    return {**base, "data_sufficient": True, "as_of": result["summary"]["as_of"], "value_cents": value,
            "history_from": since, "history_days": len(returns), "points": project(returns, value, years)}


DOSING_NOTE = (
    "Ejercicio informativo con precios de cierre reales: no es una recomendación y el pasado no garantiza el futuro. "
    "Descuenta la comisión de cada compra y el cambio a dólares que publica el broker. Reinvierte los dividendos antes "
    "de impuestos y supone que puedes comprar fracciones. No incluye impuestos ni el costo de vender."
)


class DosingPayload(BaseModel):
    ticker: str = Field(min_length=1, max_length=32)
    scenario: Literal["lump", "income"] = "lump"
    amount_cents: int = Field(ge=10_000, le=10_000_000_000)
    months: int = Field(ge=2, le=36)
    cash_yield_pct: Decimal = Field(default=Decimal(0), ge=0, le=30, decimal_places=4)
    broker: Literal["gbm", "ibkr", "alpaca", "bitso"] = "gbm"


@router.post("/dosing")
def compare_dosing(payload: DosingPayload, repository: SimulatorRepository = Depends(get_simulator_repository)):
    """Invest at once or month by month, over every stored start date. Nothing is stored."""
    ticker = payload.ticker.strip().upper()
    config = DosingConfig(ticker=ticker, scenario=payload.scenario, amount=Decimal(payload.amount_cents) / 100,
                          months=payload.months, cash_yield=payload.cash_yield_pct / 100, broker=payload.broker)
    try:
        closes = {key: usable(rows) for key, rows in repository.daily_closes([ticker, "MXN=X"]).items()}
        dividends = repository.dividend_history([ticker]).get(ticker, [])
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron leer los precios guardados") from None
    if not closes[ticker]:
        raise HTTPException(status_code=422, detail=f"No hay precios guardados de {ticker}.")
    try:
        return {**compare(config, closes[ticker], dividends, closes["MXN=X"]), "note": DOSING_NOTE}
    except DosingError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None


VALUATION_METRICS = ("pe", "pb", "debt_to_equity", "roe")
VALUATION_NOTE = (
    "Métricas informativas, no una recomendación. Usan la utilidad de los últimos 12 meses y el último balance "
    "reportados a la SEC, contra el valor de mercado más reciente de la empresa (Yahoo Finance); la mediana es la "
    "de las empresas del S&P 100 con datos. En bancos y financieras no se muestra la deuda, porque ahí no "
    "significa lo mismo."
)
NO_SEC_DATA = (
    "La SEC solo publica estados financieros de empresas de EE. UU.; para emisoras mexicanas, FIBRAs, ETFs y "
    "cripto no hay una fuente cargada."
)


DIVIDEND_NOTE = (
    "Rendimiento por dividendo: lo pagado por acción en los últimos 12 meses entre el precio de cierre más "
    "reciente (fecha ex-dividendo, datos de Yahoo Finance)."
)
DIVIDENDS_NOT_LOADED = "Rendimiento por dividendo: sin dato (aún no se descargan dividendos)."


def _dividend_yield(total: Decimal | None, close: Decimal) -> float | None:
    if total is None or close <= 0:
        return None
    return round(float(total / close) * 100, 2)


@router.get("/portfolios/{portfolio_id}/valuation")
def get_valuation(portfolio_id: uuid.UUID, repository: CompanyRepository = Depends(get_simulator_repository)):
    _require_portfolio(repository, portfolio_id)
    try:
        tickers = sorted({row["ticker"] for row in repository.get_trades(str(portfolio_id))})
        facts, _, companies = describe_companies(repository, set(tickers), date.today())
        closes = repository.latest_closes(sorted(set(facts) | set(tickers)))
        dividends = repository.trailing_dividends(sorted(set(facts) | set(tickers)), date.today() - timedelta(days=365))
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron calcular las métricas") from None

    def dividend_yield(ticker: str) -> float | None:
        if dividends is None or ticker not in closes:
            return None
        # A ticker with no dividend row in 12 months paid nothing: 0 %, not "no data".
        return _dividend_yield(dividends.get(ticker, Decimal(0)), closes[ticker][1])

    peers = {
        ticker: {**{key: companies[ticker][key] for key in VALUATION_METRICS}, "dividend_yield": dividend_yield(ticker)}
        for ticker in facts if ticker in closes
    }
    medians = {}
    for key in (*VALUATION_METRICS, "dividend_yield"):
        known = [value for peer in peers.values() if (value := peer[key]) is not None]
        medians[key] = round(median(known), 2) if known else None
    items = []
    for ticker in tickers:
        if ticker not in peers:
            items.append({"ticker": ticker, "available": False, "reason": NO_SEC_DATA,
                          "dividend_yield": dividend_yield(ticker)})
            continue
        day, close = closes[ticker]
        items.append({
            "ticker": ticker, "available": True, "price": str(close), "price_date": day,
            "income_to": (companies[ticker]["income"] or {}).get("period_end"),
            "metrics": peers[ticker], "dividend_yield": peers[ticker]["dividend_yield"],
        })
    return {"items": items, "medians": medians, "note": VALUATION_NOTE,
            "dividend_note": DIVIDENDS_NOT_LOADED if dividends is None else DIVIDEND_NOTE}


@router.post("/portfolios/{portfolio_id}/trades", status_code=201)
def add_trade(
    portfolio_id: uuid.UUID,
    payload: TradePayload,
    repository: SimulatorRepository = Depends(get_simulator_repository),
):
    _require_portfolio(repository, portfolio_id)
    ticker = payload.ticker.strip().upper()
    if payload.trade_date > date.today():
        raise HTTPException(status_code=422, detail="La fecha no puede estar en el futuro.")
    if currency_for(ticker) is None:
        raise HTTPException(status_code=422, detail="Por ahora el simulador solo acepta activos en pesos o dólares.")
    try:
        existing = _sim_trades(repository.get_trades(str(portfolio_id)))
        if not repository.daily_closes([ticker])[ticker]:
            raise HTTPException(status_code=422, detail=f"No hay precios guardados de {ticker}.")
        candidate = SimTrade(ticker=ticker, side=payload.side, trade_date=payload.trade_date,
                             quantity=payload.quantity, fee_cents=payload.fee_cents)
        _run(repository, [*existing, candidate])
        row = repository.add_trade({"portfolio_id": str(portfolio_id), "ticker": ticker, "side": payload.side,
                                    "trade_date": payload.trade_date, "quantity": payload.quantity,
                                    "fee_cents": payload.fee_cents})
    except SimulationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la operación simulada") from None
    return {**row, "quantity": format_quantity(row["quantity"])}


@router.delete("/portfolios/{portfolio_id}/trades/{trade_id}", status_code=204)
def delete_trade(
    portfolio_id: uuid.UUID, trade_id: uuid.UUID, repository: SimulatorRepository = Depends(get_simulator_repository)
):
    rows = repository.get_trades(str(portfolio_id))
    remaining = [row for row in rows if str(row["id"]) != str(trade_id)]
    if len(remaining) == len(rows):
        raise HTTPException(status_code=404, detail="La operación indicada no existe.")
    try:
        _run(repository, _sim_trades(remaining))
    except SimulationError:
        raise HTTPException(
            status_code=409, detail="No puedes borrar esta compra: una venta posterior se quedaría sin acciones."
        ) from None
    repository.delete_trade(str(portfolio_id), str(trade_id))
