"""Investment ledger API (mounted at ``/api/investments`` by ``api/main.py``).

Like the personal-finance router there is no demo data: an unreachable
database answers 503, and so does a database that has not applied
``db/migrations/0016_investment_ledger.sql`` yet, in clear text. Positions and
realized gains are derived on every read by ``brain/investments/ledger.py``.

Every figure is informational, for reconciling against broker statements;
nothing here computes a tax. Quantities, prices and FX rates travel as strings
in responses so a ``Decimal`` never degrades to a JSON float.
"""

from __future__ import annotations

import csv
import io
import logging
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from api.dependencies import get_repository
from brain.finance.currency import BASE_CURRENCY, BIGINT_MAX, normalize_currency, resolve_fx_and_base
from brain.investments.ledger import LedgerError, compute_ledger, yearly_worksheet
from brain.investments.market_value import MAX_PRICE_AGE, current_price, ticker_candidates, value_positions
from brain.investments.performance import allocation, performance_by_part, portfolio_performance
from brain.investments.plan import plan_status, symbol_key
from brain.simulator.valuation import close_on
from brain.trading_costs import BROKERS
from collector.investment_repository import InvestmentRepository
from collector.local_repository import LocalPostgresRepository

router = APIRouter()
logger = logging.getLogger("faro.api")

FX_TICKER = "MXN=X"
MAX_PLAN_CENTS = 10_000_000_000  # 100 million MXN in one month
BENCHMARKS = ("^GSPC", "^MXX")
MEXICO_TZ = ZoneInfo("America/Mexico_City")

DISCLAIMER = (
    "Informativo: no es un cálculo de impuestos ni asesoría fiscal. Costos sin actualizar por INPC. "
    "Concilia cada cifra contra las constancias de tus intermediarios y revísalas con tu contador."
)

PLAN_DISCLAIMER = (
    "Es aritmética sobre la mezcla que tú escribiste, no una recomendación. Usa el último precio guardado: "
    "el de tu orden puede ser distinto. No incluye impuestos ni la diferencia entre precio de compra y venta."
)

_MISSING_MIGRATION = "El libro de inversiones no está disponible: falta aplicar la migración 0016."


InstrumentType = Literal["accion_mx", "accion_sic", "etf", "fibra", "fondo", "deuda", "cripto", "otro"]


class InvestmentAccountPayload(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    broker: str | None = Field(default=None, max_length=80)
    currency: str = Field(default=BASE_CURRENCY, min_length=3, max_length=3)
    is_active: bool = True


class InvestmentTransactionPayload(BaseModel):
    client_id: uuid.UUID
    account_id: uuid.UUID
    trade_date: date = Field(ge=date(1970, 1, 1), le=date(2100, 12, 31))
    kind: Literal["buy", "sell", "split", "dividend", "fibra_distribution", "capital_return", "interest", "fee"]
    symbol: str = Field(min_length=1, max_length=32)
    instrument_type: InstrumentType = "otro"
    quantity: Decimal | None = Field(default=None, gt=0, max_digits=28, decimal_places=10)
    price: Decimal | None = Field(default=None, ge=0, max_digits=28, decimal_places=10)
    amount_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)
    fee_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)
    tax_withheld_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)
    currency: str = Field(min_length=3, max_length=3)
    # Send rates as strings ("17.2345") to keep every digit.
    fx_rate_to_mxn: Decimal | None = None
    fx_rate_date: date | None = None
    fx_source: Literal["manual", "banxico_fix", "broker"] | None = None
    source: str = Field(default="manual", max_length=40)
    source_ref: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)
    deleted_at: datetime | None = None


class ManualPricePayload(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)
    price_date: date
    price_mxn: Decimal = Field(gt=0, max_digits=28, decimal_places=10)
    source: str | None = Field(default=None, max_length=200)


class PlanTargetPayload(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)
    instrument_type: InstrumentType
    sleeve: Literal["indizada", "patrimonial"]
    target_pct: Decimal = Field(gt=0, le=100, decimal_places=2)

    @field_validator("symbol")
    @classmethod
    def _normalize(cls, value: str) -> str:
        if not (key := symbol_key(value)):
            raise ValueError("Escribe la clave del instrumento.")
        return key


class PlanPayload(BaseModel):
    monthly_cents: int = Field(ge=0, le=MAX_PLAN_CENTS)
    company_limit_pct: Decimal | None = Field(default=None, gt=0, le=100, decimal_places=2)
    broker: str
    targets: list[PlanTargetPayload] = Field(min_length=1, max_length=30)


def get_investment_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> InvestmentRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail="Base de datos no disponible para inversiones")
    investments = InvestmentRepository(pool=repository.pool, connection=repository.connection)
    try:
        ready = investments.tables_exist()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="Base de datos no disponible para inversiones") from None
    if not ready:
        raise HTTPException(status_code=503, detail=_MISSING_MIGRATION)
    return investments


def _json(row: dict[str, Any]) -> dict[str, Any]:
    return {key: str(value) if isinstance(value, Decimal) else value for key, value in row.items()}


@router.get("/accounts")
def get_accounts(repository: InvestmentRepository = Depends(get_investment_repository)):
    try:
        return repository.get_accounts()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las cuentas de inversión") from None


@router.put("/accounts")
def put_account(
    payload: InvestmentAccountPayload, repository: InvestmentRepository = Depends(get_investment_repository)
):
    row = payload.model_dump()
    row["name"] = row["name"].strip()
    row["currency"] = normalize_currency(row["currency"])
    try:
        return repository.upsert_account(row)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la cuenta de inversión") from None


@router.get("/transactions")
def get_transactions(
    account_id: uuid.UUID | None = Query(default=None),
    repository: InvestmentRepository = Depends(get_investment_repository),
):
    try:
        rows = repository.get_transactions(account_id=str(account_id) if account_id else None)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las operaciones") from None
    return [_json(row) for row in reversed(rows)]


def _validated_row(payload: InvestmentTransactionPayload) -> dict[str, Any]:
    row = payload.model_dump()
    row["client_id"] = str(row["client_id"])
    row["account_id"] = str(row["account_id"])
    row["symbol"] = row["symbol"].strip().upper()
    row["currency"] = normalize_currency(row["currency"])
    if row["kind"] in ("buy", "sell", "split") and row["quantity"] is None:
        raise HTTPException(status_code=422, detail="Las compras, ventas y splits necesitan una cantidad.")
    if row["currency"] == BASE_CURRENCY:
        row["fx_rate_to_mxn"] = Decimal(1)
        return row
    if row["fx_rate_to_mxn"] is None or row["fx_rate_date"] is None:
        raise HTTPException(
            status_code=422,
            detail=f"Una operación en {row['currency']} necesita el tipo de cambio a {BASE_CURRENCY} y su fecha.",
        )
    try:
        row["fx_rate_to_mxn"], _ = resolve_fx_and_base(0, row["currency"], row["fx_rate_to_mxn"])
    except (ValueError, ArithmeticError):
        raise HTTPException(status_code=422, detail="El tipo de cambio debe ser un número mayor que cero.") from None
    return row


@router.put("/transactions")
def put_transaction(
    payload: InvestmentTransactionPayload, repository: InvestmentRepository = Depends(get_investment_repository)
):
    row = _validated_row(payload)
    try:
        if repository.get_account(row["account_id"]) is None:
            raise HTTPException(status_code=422, detail="La cuenta de inversión indicada no existe.")
        # Replay the whole ledger with this operation in place (or removed, for
        # a soft delete) before saving, so it can never be left in a state it
        # cannot compute, e.g. a sale of more units than were bought -- also in
        # the account an edited operation is moved away from.
        others = [t for t in repository.get_transactions() if t["client_id"] != row["client_id"]]
        candidate = others if row["deleted_at"] else [*others, row]
        try:
            compute_ledger(candidate)
        except LedgerError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        return _json(repository.upsert_transaction(row))
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la operación") from None


def _ledger(repository: InvestmentRepository):
    try:
        accounts = {row["id"]: row for row in repository.get_accounts()}
        transactions = repository.get_transactions()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo leer el libro de inversiones") from None
    try:
        return accounts, transactions, compute_ledger(transactions)
    except LedgerError as error:
        # Only reachable if rows were edited outside the API.
        raise HTTPException(status_code=409, detail=str(error)) from None


def _today() -> date:
    return datetime.now(tz=MEXICO_TZ).date()


def _valued(
    repository: InvestmentRepository, positions: list[dict[str, Any]], transactions: list[dict[str, Any]]
) -> dict[str, Any]:
    """Positions with their market value. Prices are an extra: if they cannot be
    read, the ledger is still served at cost."""
    tickers = {name for row in positions for name in ticker_candidates(row["symbol"], row["instrument_type"])}
    closes: dict[str, Any] = {}
    manual: dict[str, Any] = {}
    if positions:
        try:
            manual = repository.get_manual_prices()
        except RuntimeError as error:
            logger.warning("manual prices unavailable: %s", error)
    if tickers:
        since = min(row["trade_date"] for row in transactions) - MAX_PRICE_AGE
        try:
            closes = repository.daily_closes([*sorted(tickers), FX_TICKER], since=since)
        except RuntimeError as error:
            logger.warning("investment positions served at cost, prices unavailable: %s", error)
    return value_positions(
        positions, transactions, closes, closes.get(FX_TICKER, []), today=_today(), manual=manual
    )


@router.put("/manual-prices")
def put_manual_price(
    payload: ManualPricePayload, repository: InvestmentRepository = Depends(get_investment_repository)
):
    """Price per unit, in MXN, of something without a public price feed."""
    if payload.price_date > _today():
        raise HTTPException(status_code=422, detail="La fecha del precio no puede ser futura.")
    row = {**payload.model_dump(), "symbol": payload.symbol.strip().upper()}
    try:
        if not repository.manual_prices_available():
            raise HTTPException(
                status_code=503, detail="No se pueden guardar precios: falta aplicar la migración 0025."
            )
        repository.upsert_manual_price(row)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar el precio") from None
    return _json(row)


def _require_plan_tables(repository: InvestmentRepository) -> None:
    if not repository.plan_available():
        raise HTTPException(
            status_code=503, detail="Tu plan de inversión no está disponible: falta aplicar la migración 0026."
        )


@router.put("/plan")
def put_plan(payload: PlanPayload, repository: InvestmentRepository = Depends(get_investment_repository)):
    if payload.broker not in BROKERS:
        raise HTTPException(status_code=422, detail="Elige una casa de bolsa de la lista.")
    row = payload.model_dump()
    targets = row.pop("targets")
    if len({target["symbol"] for target in targets}) < len(targets):
        raise HTTPException(status_code=422, detail="Cada instrumento puede aparecer una sola vez en tu mezcla.")
    total = sum(target["target_pct"] for target in targets)
    if total != 100:
        raise HTTPException(status_code=422, detail=f"Tu mezcla debe sumar 100% y suma {total}%.")
    try:
        _require_plan_tables(repository)
        repository.save_plan(row, targets)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar tu plan") from None
    return {"saved": True}


@router.get("/plan")
def get_plan(
    amount_cents: int | None = Query(default=None, ge=0, le=MAX_PLAN_CENTS),
    repository: InvestmentRepository = Depends(get_investment_repository),
):
    """The saved mix against the real positions, and how to split this month's money
    (``amount_cents``, or the plan's monthly contribution)."""
    brokers = [{"key": broker.key, "label": broker.label} for broker in BROKERS.values()]
    try:
        _require_plan_tables(repository)
        plan = repository.get_plan()
        if plan is None:
            return {"plan": None, "status": None, "brokers": brokers, "disclaimer": PLAN_DISCLAIMER}
        targets = plan["targets"]
        tickers = {name for row in targets for name in ticker_candidates(row["symbol"], row["instrument_type"])}
        today = _today()
        closes = repository.daily_closes([*sorted(tickers), FX_TICKER], since=today - 2 * MAX_PRICE_AGE)
        manual = {symbol_key(symbol): rows for symbol, rows in repository.get_manual_prices().items()}
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo leer tu plan") from None
    fx = closes.get(FX_TICKER, [])
    found = {
        row["symbol"]: current_price(row["symbol"], row["instrument_type"], closes, fx, manual, today)
        for row in targets
    }
    _, transactions, ledger = _ledger(repository)
    status = plan_status(
        targets, _valued(repository, ledger.positions, transactions)["positions"],
        {symbol: quote for symbol, quote in found.items() if quote is not None},
        amount_cents=plan["monthly_cents"] if amount_cents is None else amount_cents,
        broker=plan["broker"], company_limit_pct=plan["company_limit_pct"], fx=close_on(fx, today),
    )
    return {
        "plan": {**_json(plan), "targets": [_json(row) for row in targets]},
        "status": status, "brokers": brokers, "disclaimer": PLAN_DISCLAIMER,
    }


@router.get("/performance")
def get_performance(repository: InvestmentRepository = Depends(get_investment_repository)):
    """Return since the first purchase, the same money in each index, how today's value is
    spread, and the return of each part of the plan (``parts`` is null without a saved plan)."""
    _, transactions, result = _ledger(repository)
    positions = _valued(repository, result.positions, transactions)["positions"]
    closes: dict[str, Any] = {}
    try:
        plan = repository.get_plan() if repository.plan_available() else None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo leer tu plan") from None
    if transactions:
        since = min(row["trade_date"] for row in transactions) - MAX_PRICE_AGE
        try:
            closes = repository.daily_closes([*BENCHMARKS, FX_TICKER], since=since)
        except RuntimeError:
            raise HTTPException(status_code=503, detail="No se pudieron leer los índices") from None
    return {
        "performance": portfolio_performance(
            transactions, positions, closes, closes.get(FX_TICKER, []), BENCHMARKS, today=_today()
        ),
        "parts": performance_by_part(
            transactions, positions, plan["targets"], closes, closes.get(FX_TICKER, []), BENCHMARKS, today=_today()
        ) if plan else None,
        "allocation": allocation(positions),
        "disclaimer": DISCLAIMER,
    }


@router.get("/positions")
def get_positions(repository: InvestmentRepository = Depends(get_investment_repository)):
    accounts, transactions, result = _ledger(repository)
    positions = [
        {**row, "account_name": accounts.get(row["account_id"], {}).get("name")} for row in result.positions
    ]
    return {**_valued(repository, positions, transactions), "disclaimer": DISCLAIMER}


_CSV_COLUMNS = (
    "seccion", "fecha", "cuenta", "intermediario", "simbolo", "tipo_instrumento", "concepto", "cantidad",
    "moneda", "tipo_cambio", "fecha_tipo_cambio", "monto_mxn", "costo_mxn", "ganancia_mxn", "retencion_mxn",
)


def _pesos(cents: int | None) -> str:
    return "" if cents is None else f"{Decimal(cents) / 100:.2f}"


def _worksheet_csv(worksheet: dict[str, Any], accounts: dict[str, dict[str, Any]]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([f"# {DISCLAIMER}"])
    writer.writerow(_CSV_COLUMNS)

    def account_cells(account_id: str) -> list[str]:
        account = accounts.get(account_id, {})
        return [account.get("name") or account_id, account.get("broker") or ""]

    def trace(row: dict[str, Any]) -> list[str]:
        return [row["trade_date"].isoformat(), *account_cells(row["account_id"]), row["symbol"], row["instrument_type"]]

    def fx(row: dict[str, Any]) -> list[str]:
        fx_date = row.get("fx_rate_date")
        return [row["currency"], row["fx_rate_to_mxn"], fx_date.isoformat() if fx_date else ""]

    for row in worksheet["sales"]:
        writer.writerow(
            ["venta", *trace(row), "venta", row["quantity"], *fx(row), _pesos(row["proceeds_mxn_cents"]),
             _pesos(row["cost_mxn_cents"]), _pesos(row["gain_mxn_cents"]), _pesos(row["tax_withheld_mxn_cents"])]
        )
    for row in worksheet["income"]:
        writer.writerow(
            ["ingreso", *trace(row), row["kind"], "", *fx(row), _pesos(row["gross_mxn_cents"]), "", "",
             _pesos(row["tax_withheld_mxn_cents"])]
        )
    for row in worksheet["fees"]:
        writer.writerow(["comision", *trace(row), "comision", "", *fx(row), _pesos(row["fee_mxn_cents"]), "", "", ""])
    for row in worksheet["summary"]:
        writer.writerow(
            ["resumen", "", *account_cells(row["account_id"]), "", "", row["concept"], "", "MXN", "", "",
             _pesos(row["amount_mxn_cents"]), "", "", _pesos(row["tax_withheld_mxn_cents"])]
        )
    return buffer.getvalue()


@router.get("/worksheet")
def get_worksheet(
    year: int = Query(ge=1970, le=2100),
    format: Literal["json", "csv"] = Query(default="json"),
    repository: InvestmentRepository = Depends(get_investment_repository),
):
    """The year's papers for the accountant: every sale with its average cost,
    every dividend/distribution/interest with its withholding, and per-account
    totals by concept, all in MXN."""
    accounts, _, result = _ledger(repository)
    worksheet = yearly_worksheet(result, year)
    if format == "csv":
        return Response(
            content=_worksheet_csv(worksheet, accounts),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="faro-papeles-de-trabajo-{year}.csv"'},
        )
    return {**worksheet, "disclaimer": DISCLAIMER}
