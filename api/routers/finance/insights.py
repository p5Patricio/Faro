"""What-if and self-check endpoints: crisis drill, compound growth, fiscal discrepancy, own inflation.

Nothing is stored: amounts the user types travel in the request body and are
gone after the answer. Informational only, never tax or financial advice.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from api.dependencies import get_repository
from api.routers.finance.common import current_today, get_space, require_repository
from api.services.finance import trailing_baseline
from brain.finance.compound import grow
from brain.finance.currency import BIGINT_MAX
from brain.finance.discrepancy import compare, net_invested_cents, yearly_outflows
from brain.finance.liquidity import is_liquidity_classified, summarize_net_worth_liquidity
from brain.finance.personal_inflation import personal_inflation
from brain.finance.stress import run_drill, worst_fall
from collector.cfdi_repository import CfdiRepository
from collector.investment_repository import InvestmentRepository
from collector.local_repository import LocalPostgresRepository
from collector.macro_repository import MacroRepository
from collector.repositories.base import DEFAULT_SPACE_SLUG

router = APIRouter()

CRISIS_NOTE = (
    "Es un ejercicio, no un pronóstico. Primero se gasta el efectivo y después se venden inversiones a su valor ya "
    "caído. No incluye intereses, impuestos ni comisiones por vender."
)
COMPOUND_NOTE = (
    "Es una cuenta con supuestos fijos que tú escribes, no un pronóstico: el mercado sube y baja, y el orden de los "
    "años cambia el resultado. Cada aportación entra al final del mes y siempre es la misma. No incluye impuestos ni "
    "comisiones por comprar o vender."
)
DISCREPANCY_NOTE = (
    "Informativo: Faro solo suma lo que registraste y no determina una discrepancia fiscal. El artículo 91 de la LISR "
    "compara las salidas de dinero del año (gastos, compras de bienes, depósitos, inversiones y pagos de tarjeta) con "
    "los ingresos declarados; los traspasos entre tus propias cuentas no cuentan. Revísalo con tu contador."
)
ARTICLE_URL = "https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf"
INFLATION_NOTE = (
    "Compara el precio por unidad de los productos que se repiten en tus facturas: los últimos 12 meses contra los 12 "
    "anteriores, antes de descuentos e IVA. Solo cuenta lo que facturaste."
)


class CrisisPayload(BaseModel):
    income_drop_pct: int = Field(default=100, ge=0, le=100)
    months_without_income: int = Field(default=6, ge=1, le=24)
    market_drop_pct: int = Field(default=30, ge=0, le=95)
    extra_expense_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)
    investments_cents: int = Field(default=0, ge=0, le=BIGINT_MAX)


class CompoundPayload(BaseModel):
    initial_cents: int = Field(default=0, ge=0, le=10**11)
    monthly_cents: int = Field(default=0, ge=0, le=10**10)
    years: int = Field(ge=1, le=60)
    return_pct: Decimal = Field(ge=-50, le=30, max_digits=8)
    fee_pct: Decimal = Field(default=Decimal(0), ge=0, le=10, max_digits=8)
    inflation_pct: Decimal = Field(default=Decimal(0), ge=0, le=30, max_digits=8)
    compare_fee_pct: Decimal | None = Field(default=None, ge=0, le=10, max_digits=8)

    @model_validator(mode="after")
    def _needs_money(self) -> CompoundPayload:
        if self.initial_cents + self.monthly_cents == 0:
            raise ValueError("Escribe un monto inicial o una aportación mensual.")
        return self


class DiscrepancyPayload(BaseModel):
    year: int = Field(ge=2000, le=2100)
    declared_income_cents: int = Field(ge=0, le=BIGINT_MAX)
    include_investments: bool = False


@router.post("/crisis")
def run_crisis(
    payload: CrisisPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    try:
        baseline = trailing_baseline(
            repository, repository.get_finance_categories(), current_today().strftime("%Y-%m"), space
        )
        snapshots = repository.get_finance_net_worth_snapshots(limit=1, space=space)
        liquidity = summarize_net_worth_liquidity(
            snapshots[0]["items"] if snapshots else [],
            flags_available=repository.net_worth_liquidity_flags_available(),
        )
        closes = repository.daily_closes(["^GSPC", "^MXX"])
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular el simulacro") from None

    reason = None
    if not snapshots:
        reason = "Registra tu patrimonio para saber con cuánto dinero disponible cuentas."
    elif not is_liquidity_classified(liquidity):
        reason = "Marca en Patrimonio qué cuentas tienen dinero disponible."
    elif baseline["months_used"] == 0 or baseline["avg_spending_cents"] <= 0:
        reason = "Faltan movimientos: hace falta al menos un mes completo con gastos registrados."
    falls = {ticker: worst_fall(series) for ticker, series in closes.items()}
    base: dict[str, Any] = {"note": CRISIS_NOTE, "worst_falls": falls, "data_sufficient": reason is None,
                            "reason": reason}
    if reason is not None:
        return base

    def drill(spending_cents: int) -> dict[str, Any]:
        return {"spending_cents": spending_cents, **run_drill(
            cash_cents=liquidity["liquid_assets_cents"] or 0, income_cents=baseline["avg_income_cents"],
            spending_cents=spending_cents, **payload.model_dump(),
        )}

    return {
        **base,
        "months_used": baseline["months_used"],
        "cash_cents": liquidity["liquid_assets_cents"] or 0,
        "income_cents": baseline["avg_income_cents"],
        "usual": drill(baseline["avg_spending_cents"]),
        # Without any expense marked as essential there is nothing to cut down to.
        "essentials": drill(baseline["avg_necesidad_cents"]) if baseline["avg_necesidad_cents"] > 0 else None,
    }


@router.post("/compound")
def run_compound(payload: CompoundPayload):
    """Pure calculation: it needs no database."""
    inputs = payload.model_dump(exclude={"compare_fee_pct"})
    other = payload.compare_fee_pct
    return {
        "result": grow(**inputs),
        "compared": None if other is None else grow(**{**inputs, "fee_pct": other}),
        "note": COMPOUND_NOTE,
    }


@router.post("/fiscal-discrepancy")
def check_discrepancy(
    payload: DiscrepancyPayload,
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    repository = require_repository(repository)
    invested: int | None = None
    try:
        rows = [
            row
            for month in range(1, 13)
            for row in repository.get_finance_transactions(
                month=f"{payload.year:04d}-{month:02d}", limit=10_000, space=space
            )
        ]
        investments = InvestmentRepository(pool=repository.pool, connection=repository.connection)
        if space == DEFAULT_SPACE_SLUG and investments.tables_exist():
            invested = net_invested_cents(investments.get_transactions(account_id=None), payload.year)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron sumar los movimientos del año") from None
    totals = yearly_outflows(rows)
    outflows = totals["recorded_expense_cents"] + (invested or 0 if payload.include_investments else 0)
    return {
        "year": payload.year, **totals, "net_invested_cents": invested,
        **compare(outflows, payload.declared_income_cents), "note": DISCREPANCY_NOTE, "source_url": ARTICLE_URL,
    }


@router.get("/personal-inflation")
def get_personal_inflation(repository: LocalPostgresRepository | None = Depends(get_repository)):
    repository = require_repository(repository)
    today = current_today()
    try:
        cfdi = CfdiRepository(pool=repository.pool, connection=repository.connection)
        if not cfdi.table_exists():
            raise HTTPException(
                status_code=503, detail="Las facturas no están disponibles: falta aplicar la migración 0017."
            )
        documents = [row for year in range(today.year - 2, today.year + 1) for row in cfdi.get_documents(year)]
        macro = MacroRepository(pool=repository.pool, connection=repository.connection)
        official = macro.get_recent_observations(["mx_inflation_yoy"], 1) if macro.tables_exist() else {}
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular tu inflación") from None
    latest = official.get("mx_inflation_yoy")
    return {
        **personal_inflation(documents, today),
        "official": {"date": latest[-1][0], "value": latest[-1][1]} if latest else None,
        "note": INFLATION_NOTE,
    }
