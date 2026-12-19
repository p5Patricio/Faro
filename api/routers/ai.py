"""AI / Gemini status endpoint (mounted at ``/api/ai`` by ``api/main.py``).

Reports whether ``GEMINI_API_KEY`` is configured (boolean only, never the key
value) and each model's daily usage against its Pacific-time budget window.
Degrades with a clear 503 message until migration 0019 is applied.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from api.dependencies import get_repository
from brain.llm.config import GeminiConfig
from brain.llm.repository import LlmRepository
from collector.local_repository import LocalPostgresRepository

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
