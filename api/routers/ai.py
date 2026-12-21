"""AI / Gemini status and output endpoints (mounted at ``/api/ai`` by ``api/main.py``).

Reports whether ``GEMINI_API_KEY`` is configured (boolean only, never the key
value), each model's daily usage against its Pacific-time budget window, and
the latest persisted public-data AI outputs (news digest and daily analysis).
Degrades with a clear 503 message until migration 0019 is applied.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from brain.llm.config import GeminiConfig
from brain.llm.daily_analysis import DAILY_ANALYSIS_KIND
from brain.llm.digest import DIGEST_KIND
from brain.llm.repository import LlmRepository
from brain.llm.scorecard import BENCHMARK, DEFAULT_HORIZON, score_analyses
from collector.local_repository import LocalPostgresRepository
from collector.simulator_repository import SimulatorRepository

router = APIRouter()


def get_llm_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> LlmRepository:
    unavailable = HTTPException(status_code=503, detail="Base de datos no disponible para el estado de IA.")
    if repository is None:
        raise unavailable
    llm_repo = LlmRepository(pool=repository.pool, connection=repository.connection)
    try:
        ready = llm_repo.tables_exist()
    except RuntimeError:
        raise unavailable from None
    if not ready:
        raise HTTPException(
            status_code=503,
            detail="El estado de IA no está disponible: falta aplicar la migración 0019.",
        )
    return llm_repo


def get_gemini_config() -> GeminiConfig:
    return GeminiConfig.from_env()


def _latest_output_response(
    repository: LlmRepository,
    config: GeminiConfig,
    *,
    kind: str,
    subject_label: str,
    not_configured_reason: str,
    empty_reason: str,
) -> dict[str, Any]:
    try:
        row = repository.get_latest_output(kind)
    except RuntimeError:
        raise HTTPException(status_code=503, detail=f"No se pudo consultar {subject_label}.") from None

    if row is None:
        return {
            "data_sufficient": False,
            "reason": not_configured_reason if not config.configured else empty_reason,
            "model": None,
            "generated_at": None,
            "as_of": None,
            "payload": None,
        }

    return {
        "data_sufficient": True,
        "reason": None,
        "model": row["model"],
        "generated_at": row["created_at"].isoformat(),
        "as_of": row["as_of"].isoformat(),
        "payload": row["payload"],
    }


@router.get("/status")
def get_ai_status(
    repository: LlmRepository = Depends(get_llm_repository),
    config: GeminiConfig = Depends(get_gemini_config),
):
    model_ids = [spec.model for spec in config.models]
    try:
        counts = repository.count_calls_today_by_model(model_ids)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo consultar el uso de IA.") from None

    return {
        "configured": config.configured,
        "models": [
            {
                "role": spec.role,
                "model": spec.model,
                "used_today": counts.get(spec.model, 0),
                "budget": spec.daily_budget,
                "rpm": spec.rpm,
            }
            for spec in config.models
        ],
        "window_timezone": config.window_timezone,
    }


@router.get("/news-digest")
def get_ai_news_digest(
    repository: LlmRepository = Depends(get_llm_repository),
    config: GeminiConfig = Depends(get_gemini_config),
):
    return _latest_output_response(
        repository,
        config,
        kind=DIGEST_KIND,
        subject_label="el resumen de noticias con IA",
        not_configured_reason=(
            "La IA de Gemini no está configurada. Define GEMINI_API_KEY en el entorno "
            "para habilitar el resumen automático de noticias."
        ),
        empty_reason=(
            "Aún no hay un resumen de noticias generado. Se actualiza automáticamente "
            "cada 2 horas entre las 07:15 y las 23:15."
        ),
    )


@router.get("/daily-analysis")
def get_ai_daily_analysis(
    repository: LlmRepository = Depends(get_llm_repository),
    config: GeminiConfig = Depends(get_gemini_config),
):
    return _latest_output_response(
        repository,
        config,
        kind=DAILY_ANALYSIS_KIND,
        subject_label="el análisis diario con IA",
        not_configured_reason=(
            "La IA de Gemini no está configurada. Define GEMINI_API_KEY en el entorno "
            "para habilitar el análisis diario del mercado."
        ),
        empty_reason=(
            "Aún no hay un análisis diario generado. Se ejecuta automáticamente "
            "todos los días a las 07:30."
        ),
    )


SCORECARD_NOTE = (
    "Marcador informativo: compara lo que dijo cada análisis con lo que hizo el precio después. "
    "Una racha buena o mala con pocos casos no dice mucho; no es una recomendación."
)


@router.get("/scorecard")
def get_ai_scorecard(
    horizon_days: int = Query(DEFAULT_HORIZON, ge=1, le=60),
    repository: LlmRepository = Depends(get_llm_repository),
):
    try:
        outputs = repository.list_outputs(DAILY_ANALYSIS_KIND)
        tickers = {
            str(item.get("ticker", "")).upper()
            for output in outputs
            for key in ("promising", "discard")
            for item in (output["payload"] or {}).get(key) or []
        }
        prices = SimulatorRepository(pool=repository.pool, connection=repository.connection)
        closes = prices.daily_closes(sorted(tickers | {BENCHMARK}))
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular el marcador de la IA.") from None
    return {**score_analyses(outputs, closes, horizon_days), "analyses": len(outputs), "note": SCORECARD_NOTE}
