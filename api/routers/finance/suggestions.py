"""Category suggestions from the local AI. Nothing is saved until the user confirms.

The model runs on this computer (``brain/local_ai.py``). A confirmed suggestion is
stored through the existing ``PUT /category-rules``.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository, require_known_origin
from api.routers.finance.common import get_space, require_repository
from api.services.finance import MONTH_PATTERN
from brain import local_ai
from brain.finance.suggestions import MAX_MERCHANTS, batches, build_prompt, group_merchants, read_answer
from collector.local_repository import LocalPostgresRepository

router = APIRouter()

JOB_KIND = "category_suggestions"


def _pending(repository: LocalPostgresRepository | None, space: str, month: str) -> list[dict[str, Any]]:
    try:
        return group_merchants(require_repository(repository).list_uncategorized(space, month))
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron leer los movimientos sin categoría") from None


def _job_view(pending: list[dict[str, Any]], context: dict[str, str]) -> dict[str, Any] | None:
    """The last task if it belongs to this space and month, without the merchants
    the user has already categorized."""
    job = local_ai.RUNNER.job
    if job is None or job.kind != JOB_KIND or job.context != context:
        return None
    open_merchants = {(group["merchant"], group["kind"]) for group in pending}
    return {
        "status": job.status,
        "done": job.done,
        "total": job.total,
        "error": job.error,
        "released": job.released,
        "suggestions": [s for s in job.result or [] if (s["merchant"], s["kind"]) in open_merchants],
    }


@router.get("/category-suggestions")
def get_category_suggestions(
    month: str = Query(pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    pending = _pending(repository, space, month)
    job = _job_view(pending, {"space": space, "month": month})
    running = job is not None and job["status"] == "running"
    return {"pending": len(pending), "local_ai": None if running else local_ai.readiness(), "job": job}


@router.post("/category-suggestions", status_code=202, dependencies=[Depends(require_known_origin)])
def post_category_suggestions(
    month: str = Query(pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    pending = _pending(repository, space, month)
    if not pending:
        raise HTTPException(status_code=422, detail="No hay movimientos con comercio por clasificar en este mes.")
    try:
        categories = require_repository(repository).get_finance_categories()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudieron leer las categorías") from None
    selected = pending[:MAX_MERCHANTS]

    def work(model: local_ai.LocalModel, job: local_ai.Job) -> Iterator[list[dict[str, Any]]]:
        job.total = len(selected)
        found: list[dict[str, Any]] = []
        for batch in batches(selected):
            prompt, schema = build_prompt(batch, categories)
            found = found + read_answer(model.ask_json(prompt, schema), batch, categories)
            job.done = len(found)
            yield found

    context = {"space": space, "month": month}
    try:
        local_ai.RUNNER.start(JOB_KIND, context, work)
    except local_ai.LocalAiError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None
    return _job_view(pending, context)


@router.delete("/category-suggestions", status_code=202)
def cancel_category_suggestions():
    local_ai.RUNNER.cancel(JOB_KIND)
    return {"status": "canceling"}
