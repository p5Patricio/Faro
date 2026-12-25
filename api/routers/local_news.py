"""Local AI backup for headline sentiment (mounted at ``/api/ai``). Started by hand."""

from __future__ import annotations

from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException

from api.dependencies import get_repository, require_known_origin
from brain import local_ai
from brain.llm.local_sentiment import BATCH_SIZE, LOCAL_NEWS_LIMIT, SCHEMA, build_prompt, read_answer
from collector.local_repository import LocalPostgresRepository
from collector.news_repository import NewsRepository

router = APIRouter()

JOB_KIND = "headline_sentiment"
UNAVAILABLE = "No se pudieron leer los titulares pendientes."


def get_news_repository(repository: LocalPostgresRepository | None = Depends(get_repository)) -> NewsRepository:
    if repository is None:
        raise HTTPException(status_code=503, detail=UNAVAILABLE)
    return NewsRepository(pool=repository.pool, connection=repository.connection)


@router.get("/local-news")
def get_local_news(news: NewsRepository = Depends(get_news_repository)):
    try:
        pending = len(news.get_unscored_headlines())
    except RuntimeError:
        raise HTTPException(status_code=503, detail=UNAVAILABLE) from None
    job = local_ai.RUNNER.job
    if job is not None and job.kind != JOB_KIND:
        job = None
    return {
        "pending": pending,
        "local_ai": None if job is not None and job.status == "running" else local_ai.readiness(),
        "job": None if job is None else {
            "status": job.status, "done": job.done, "total": job.total, "error": job.error, "released": job.released,
        },
    }


@router.post("/local-news", status_code=202, dependencies=[Depends(require_known_origin)])
def post_local_news(news: NewsRepository = Depends(get_news_repository)):
    try:
        rows = news.get_unscored_headlines(limit=LOCAL_NEWS_LIMIT)
    except RuntimeError:
        raise HTTPException(status_code=503, detail=UNAVAILABLE) from None
    if not rows:
        raise HTTPException(status_code=422, detail="No hay titulares pendientes.")

    def work(model: local_ai.LocalModel, job: local_ai.Job) -> Iterator[None]:
        job.total = len(rows)
        for start in range(0, len(rows), BATCH_SIZE):
            batch = rows[start : start + BATCH_SIZE]
            # Only fills headlines that are still empty, so Gemini's scores stay.
            news.update_sentiment_scores(read_answer(model.ask_json(build_prompt(batch), SCHEMA), batch))
            job.done = start + len(batch)
            yield None

    try:
        local_ai.RUNNER.start(JOB_KIND, {}, work)
    except local_ai.LocalAiError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from None
    return get_local_news(news)


@router.delete("/local-news", status_code=202)
def cancel_local_news():
    local_ai.RUNNER.cancel(JOB_KIND)
    return {"status": "canceling"}
