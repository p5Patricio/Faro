"""Decision journal API (mounted at ``/api/journal`` by ``api/main.py``).

The user writes a decision, its thesis and what would change their mind; Faro
scores it later against the market (``brain/journal.py``). The server sets the
day and there is no edit, so nobody can backdate or rewrite a thesis; a typo can
be deleted the same day. 503 until migration 0024 is applied. Informational only.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from api.dependencies import get_repository
from brain.journal import MAX_PRICE_GAP, MIN_DECISIONS, benchmark_for, review, scoreboard
from collector.journal_repository import JournalRepository
from collector.local_repository import LocalPostgresRepository

router = APIRouter()

MEXICO_TZ = ZoneInfo("America/Mexico_City")
DISCLAIMER = (
    "Informativo, no es una recomendación. Un acierto significa que la decisión le ganó a su índice (S&P 500 para "
    "activos en dólares, IPC para activos en pesos) en ese plazo, sin contar dividendos, comisiones ni impuestos."
)
_UNAVAILABLE = "Base de datos no disponible para el diario de decisiones"


class DecisionPayload(BaseModel):
    ticker: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=1, max_length=32)]
    action: Literal["buy", "sell", "hold", "avoid"]
    thesis: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    change_my_mind: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    confidence_pct: int = Field(ge=50, le=100)


def get_today() -> date:
    return datetime.now(tz=MEXICO_TZ).date()


def get_journal_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> JournalRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE)
    journal = JournalRepository(pool=repository.pool, connection=repository.connection)
    try:
        ready = journal.tables_exist()
    except RuntimeError:
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from None
    if not ready:
        raise HTTPException(
            status_code=503, detail="El diario de decisiones no está disponible: falta aplicar la migración 0024."
        )
    return journal


@router.get("/decisions")
def list_decisions(repository: JournalRepository = Depends(get_journal_repository), today: date = Depends(get_today)):
    try:
        rows = repository.list_decisions()
        tickers = sorted({row["ticker"] for row in rows})
        indices = sorted({index for ticker in tickers if (index := benchmark_for(ticker))})
        since = min((row["decided_on"] for row in rows), default=today) - MAX_PRICE_GAP
        closes = repository.daily_closes([*tickers, *indices], since=since)
        signals = repository.live_signals(tickers)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo leer el diario de decisiones") from None
    decisions = [
        {**row, "can_delete": row["decided_on"] == today,
         **review(row, closes, signals.get(row["ticker"], []), today)}
        for row in rows
    ]
    return {"decisions": decisions, "scoreboard": scoreboard(decisions), "min_decisions": MIN_DECISIONS,
            "disclaimer": DISCLAIMER}


@router.post("/decisions", status_code=201)
def add_decision(
    payload: DecisionPayload,
    repository: JournalRepository = Depends(get_journal_repository),
    today: date = Depends(get_today),
):
    if benchmark_for(payload.ticker) is None:
        raise HTTPException(status_code=422, detail="Por ahora el diario solo acepta activos en pesos o dólares.")
    try:
        if not repository.daily_closes([payload.ticker], since=today - timedelta(days=10))[payload.ticker]:
            raise HTTPException(
                status_code=422, detail=f"No hay precios recientes de {payload.ticker}; no se podría evaluar después."
            )
        return repository.add_decision({**payload.model_dump(), "decided_on": today})
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo guardar la decisión") from None


@router.delete("/decisions/{decision_id}", status_code=204)
def delete_decision(
    decision_id: uuid.UUID,
    repository: JournalRepository = Depends(get_journal_repository),
    today: date = Depends(get_today),
):
    try:
        if repository.delete_decision(str(decision_id), today):
            return
        exists = repository.get_decision(str(decision_id)) is not None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo borrar la decisión") from None
    if exists:
        raise HTTPException(status_code=409, detail="Una decisión solo se puede borrar el día en que se escribió.")
    raise HTTPException(status_code=404, detail="La decisión indicada no existe.")
