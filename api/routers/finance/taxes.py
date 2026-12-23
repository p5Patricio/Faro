"""Tax calendar and personal-deduction cap. Informational: never a tax computation."""

from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from api.dependencies import get_repository
from api.routers.finance.common import current_today, require_repository
from brain.finance.currency import BIGINT_MAX
from brain.finance.deductions import deduction_cap, used_deductions
from brain.finance.tax_config import calendar_years, parameter, upcoming_events
from collector.cfdi_repository import CfdiRepository
from collector.local_repository import LocalPostgresRepository

router = APIRouter()

CALENDAR_NOTE = (
    "Los pagos provisionales solo aplican si tienes actividad empresarial, honorarios o renta de inmuebles; los "
    "dividendos del extranjero se pagan en ese mismo plazo. Confirma tus obligaciones con tu contador."
)
DEDUCTIONS_NOTE = (
    "Hoja de trabajo, no un cálculo de impuestos. Suma tus facturas según el uso que declaró quien las emitió, sin "
    "restar reembolsos ni revisar los demás requisitos. Confírmalo con tu contador."
)
CAP_KEYS = ("uma_anual", "deducciones_personales_tope_umas", "deducciones_personales_tope_porcentaje")


class DeductionsPayload(BaseModel):
    year: int = Field(ge=2000, le=2100)
    total_income_cents: int = Field(ge=0, le=BIGINT_MAX)


@router.get("/tax-calendar")
def get_tax_calendar(days: int = Query(default=120, ge=1, le=366)):
    return {
        "today": current_today(), "events": upcoming_events(current_today(), days),
        "years_loaded": calendar_years(), "note": CALENDAR_NOTE,
    }


@router.post("/deductions")
def get_deductions(payload: DeductionsPayload, repository: LocalPostgresRepository | None = Depends(get_repository)):
    """The income is typed by the user, travels in the body and is not stored."""
    repository = require_repository(repository)
    try:
        cfdi = CfdiRepository(pool=repository.pool, connection=repository.connection)
        if not cfdi.table_exists():
            raise HTTPException(
                status_code=503, detail="Las facturas no están disponibles: falta aplicar la migración 0017."
            )
        documents = cfdi.get_documents(payload.year)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron obtener las facturas") from None

    rules = [parameter(payload.year, key) for key in CAP_KEYS]
    cap = None
    sources = []
    if all(rules):
        found = [rule for rule in rules if rule is not None]
        uma, count, percentage = (Decimal(str(rule["value"])) for rule in found)
        cap = deduction_cap(payload.total_income_cents, uma, count, percentage)
        sources = [
            {"key": key, "value": rule["value"], "status": rule["status"], "source_url": rule["source_url"],
             "consulted": rule["consulted"], "note": rule["note"]}
            for key, rule in zip(CAP_KEYS, found, strict=True)
        ]
    used = used_deductions(documents)
    return {
        "year": payload.year, **used, "cap": cap,
        "remaining_cents": max(cap["cap_cents"] - used["used_cents"], 0) if cap else None,
        "reason": None if cap else f"Faro no tiene los parámetros fiscales verificados de {payload.year}.",
        "sources": sources, "note": DEDUCTIONS_NOTE,
    }
