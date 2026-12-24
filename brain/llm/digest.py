"""Periodic news digest powered by Gemini 3.5 Flash-Lite (public data only).

Reads recent headlines from ``news_headlines`` (last 2 hours, falling back to
24 hours when fewer than 5 headlines exist, capped at 300), sends ONE
structured-JSON prompt to the ``digest`` model, and persists the validated
digest in ``llm_outputs`` under ``kind="news_digest"``.

Headlines are numbered and the model cites them by number, so every sector note
and notable item stored here points at a real headline: an unknown number is
dropped instead of being shown.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from brain.llm.client import BudgetExceeded, GeminiClient, GeminiNotConfigured
from brain.llm.repository import LlmRepository
from collector.local_repository import LocalPostgresRepository

DIGEST_KIND = "news_digest"
DIGEST_PROMPT_VERSION = "digest-v2"
DIGEST_ROLE = "digest"

DEFAULT_PRIMARY_WINDOW_HOURS = 2
DEFAULT_FALLBACK_WINDOW_HOURS = 24
DEFAULT_MIN_PRIMARY_HEADLINES = 5
DEFAULT_MAX_HEADLINES = 300


MAX_NOTABLE = 5
MAX_SECTORS = 8

Sentiment = Literal["positive", "neutral", "negative", "mixed"]


class DigestTheme(BaseModel):
    title_es: str
    tickers: list[str] = Field(default_factory=list)
    sentiment: Sentiment


class SectorDraft(BaseModel):
    sector_es: str
    sentiment: Sentiment
    note_es: str
    headline_number: int
    tickers: list[str] = Field(default_factory=list)


class NotableDraft(BaseModel):
    headline_number: int
    why_es: str


class NewsDigestDraft(BaseModel):
    """What the model answers; ``resolve_draft`` turns it into the stored payload."""

    summary_es: str
    overall_sentiment: Sentiment
    themes: list[DigestTheme] = Field(default_factory=list)
    sectors: list[SectorDraft] = Field(default_factory=list)
    notable: list[NotableDraft] = Field(default_factory=list)


def group_headlines(rows: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Merge the same headline published for several tickers, keeping the order."""
    grouped: dict[str, dict[str, Any]] = {}
    for row in rows:
        headline = str(row.get("headline") or "").strip()
        if not headline:
            continue
        item = grouped.setdefault(
            headline.casefold(),
            {
                "headline": headline,
                "tickers": [],
                "source": str(row.get("source") or "").strip(),
                "sentiment": str(row.get("sentiment_label") or "").strip().lower(),
            },
        )
        ticker = str(row.get("ticker") or "").strip().upper()
        if ticker and ticker not in item["tickers"]:
            item["tickers"].append(ticker)
    return list(grouped.values())


def resolve_draft(draft: NewsDigestDraft, headlines: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Replace headline numbers with the real headlines and drop unknown numbers.
    Tickers of a sector note are limited to the ones that appear in the news."""
    known = {ticker for item in headlines for ticker in item["tickers"]}

    def cited(number: int) -> Mapping[str, Any] | None:
        return headlines[number - 1] if 1 <= number <= len(headlines) else None

    sectors = [
        {
            "sector_es": note.sector_es,
            "sentiment": note.sentiment,
            "note_es": note.note_es,
            "headline": source["headline"],
            "tickers": [t for t in (raw.strip().upper() for raw in note.tickers) if t in known],
        }
        for note in draft.sectors
        if (source := cited(note.headline_number)) is not None
    ]
    notable = [
        {"ticker": ", ".join(source["tickers"][:3]), "headline": source["headline"], "why_es": item.why_es}
        for item in draft.notable
        if (source := cited(item.headline_number)) is not None
    ]
    return {
        "summary_es": draft.summary_es,
        "overall_sentiment": draft.overall_sentiment,
        "themes": [theme.model_dump(mode="json") for theme in draft.themes],
        "sectors": sectors[:MAX_SECTORS],
        "notable": notable[:MAX_NOTABLE],
    }


def round_window_end_to_hour(window_end: datetime) -> datetime:
    """Normalize ``window_end`` to UTC and floor to the start of the hour."""
    utc_dt = window_end.replace(tzinfo=UTC) if window_end.tzinfo is None else window_end.astimezone(UTC)
    return utc_dt.replace(minute=0, second=0, microsecond=0)


def _query_headlines_window(
    repository: LocalPostgresRepository,
    *,
    since: datetime,
    until: datetime,
    limit: int,
) -> list[dict[str, Any]]:
    query = """
        SELECT a.ticker, nh.headline, nh.source, nh.published_at, nh.sentiment_label
        FROM news_headlines nh
        JOIN assets a ON a.id = nh.asset_id
        WHERE nh.published_at >= %s AND nh.published_at <= %s
        ORDER BY nh.published_at DESC, nh.id DESC
        LIMIT %s
    """
    with repository._cursor() as cur:
        cur.execute(query, (since, until, limit))
        return cur.fetchall()


def fetch_digest_headlines(
    repository: LocalPostgresRepository,
    *,
    window_end: datetime,
    primary_hours: int = DEFAULT_PRIMARY_WINDOW_HOURS,
    fallback_hours: int = DEFAULT_FALLBACK_WINDOW_HOURS,
    min_primary_headlines: int = DEFAULT_MIN_PRIMARY_HEADLINES,
    max_headlines: int = DEFAULT_MAX_HEADLINES,
) -> tuple[list[dict[str, Any]], int]:
    """Return recent public headlines and the window duration (hours) actually used."""
    utc_end = window_end.replace(tzinfo=UTC) if window_end.tzinfo is None else window_end.astimezone(UTC)
    rows = _query_headlines_window(
        repository,
        since=utc_end - timedelta(hours=primary_hours),
        until=utc_end,
        limit=max_headlines,
    )
    if len(rows) >= min_primary_headlines or fallback_hours <= primary_hours:
        return rows, primary_hours

    fallback_rows = _query_headlines_window(
        repository,
        since=utc_end - timedelta(hours=fallback_hours),
        until=utc_end,
        limit=max_headlines,
    )
    return fallback_rows, fallback_hours


def build_digest_prompt(
    headlines: Sequence[Mapping[str, Any]],
    *,
    window_hours: int,
    as_of: datetime,
) -> str:
    """Build a single prompt from ``group_headlines`` output, in neutral Mexican Spanish."""
    lines: list[str] = []
    for number, item in enumerate(headlines, start=1):
        meta: list[str] = []
        if item["source"]:
            meta.append(f"fuente: {item['source']}")
        if item["sentiment"]:
            meta.append(f"sentimiento: {item['sentiment']}")
        suffix = f" ({', '.join(meta)})" if meta else ""
        lines.append(f"{number}. [{', '.join(item['tickers'])}] {item['headline']}{suffix}")

    headline_block = "\n".join(lines)
    return (
        "Eres un analista informativo de noticias financieras para un usuario individual en México.\n"
        "Reglas estrictas:\n"
        "- Responde en español neutro de México (sin voseo).\n"
        "- Contenido estrictamente informativo: nunca des asesoría de inversión ni recomendaciones de compra/venta.\n"
        "- Usa únicamente los titulares proporcionados; no inventes hechos, cifras ni emisoras.\n"
        "- Devuelve JSON válido que cumpla exactamente el esquema:\n"
        "  * summary_es: resumen claro en 3 a 5 oraciones.\n"
        "  * overall_sentiment: tono general del conjunto (positive | neutral | negative | mixed).\n"
        "  * themes: lista de temas principales con title_es, tickers[] y sentiment "
        "(positive | neutral | negative | mixed).\n"
        f"  * sectors: máximo {MAX_SECTORS} sectores con noticias relevantes. En cada uno: sector_es, "
        "sentiment, note_es (una oración que explica cómo podría afectar la noticia al sector, en "
        "condicional), headline_number (número del titular en que se basa) y tickers mencionados.\n"
        f"  * notable: máximo {MAX_NOTABLE} titulares destacados con headline_number y why_es.\n\n"
        f"Corte (UTC): {as_of.isoformat()} | Ventana: últimas {window_hours} horas | "
        f"Total de titulares: {len(lines)}\n\n"
        f"Titulares:\n{headline_block}\n"
    )


def _output_exists(
    llm_repo: LlmRepository,
    *,
    kind: str,
    subject: str | None,
    as_of: datetime,
    prompt_version: str,
) -> bool:
    with llm_repo._cursor() as cur:
        cur.execute(
            "SELECT 1 FROM llm_outputs "
            "WHERE kind = %s AND coalesce(subject, '') = coalesce(%s, '') "
            "AND as_of = %s AND prompt_version = %s LIMIT 1",
            (kind, subject, as_of, prompt_version),
        )
        return cur.fetchone() is not None


def _skip_result(
    *,
    reason: str,
    model: str,
    as_of: datetime,
    headlines_count: int = 0,
    window_hours: int | None = None,
) -> dict[str, Any]:
    return {
        "status": "skipped",
        "reason": reason,
        "model": model,
        "as_of": as_of.isoformat(),
        "prompt_version": DIGEST_PROMPT_VERSION,
        "headlines_count": headlines_count,
        "window_hours": window_hours,
        "output_id": None,
    }


def generate_news_digest(
    repository: LocalPostgresRepository,
    llm_repo: LlmRepository,
    client: GeminiClient,
    *,
    now: datetime | None = None,
    primary_hours: int = DEFAULT_PRIMARY_WINDOW_HOURS,
    fallback_hours: int = DEFAULT_FALLBACK_WINDOW_HOURS,
    min_primary_headlines: int = DEFAULT_MIN_PRIMARY_HEADLINES,
    max_headlines: int = DEFAULT_MAX_HEADLINES,
) -> dict[str, Any]:
    """Generate and persist one news digest for the current hour window."""
    window_end = now if now is not None else datetime.now(tz=UTC)
    as_of = round_window_end_to_hour(window_end)
    model = client.config.spec_for_role(DIGEST_ROLE).model

    if not client.config.configured:
        return _skip_result(reason="not_configured", model=model, as_of=as_of)

    if not llm_repo.tables_exist():
        return _skip_result(reason="migration_0019_pending", model=model, as_of=as_of)

    if _output_exists(
        llm_repo,
        kind=DIGEST_KIND,
        subject=None,
        as_of=as_of,
        prompt_version=DIGEST_PROMPT_VERSION,
    ):
        return _skip_result(reason="already_exists", model=model, as_of=as_of)

    headlines, window_hours = fetch_digest_headlines(
        repository,
        window_end=window_end,
        primary_hours=primary_hours,
        fallback_hours=fallback_hours,
        min_primary_headlines=min_primary_headlines,
        max_headlines=max_headlines,
    )
    if not headlines:
        return _skip_result(
            reason="no_headlines",
            model=model,
            as_of=as_of,
            headlines_count=0,
            window_hours=window_hours,
        )

    grouped = group_headlines(headlines)
    prompt = build_digest_prompt(grouped, window_hours=window_hours, as_of=as_of)
    try:
        result = client.generate_json(model, prompt, NewsDigestDraft, kind=DIGEST_KIND)
    except GeminiNotConfigured:
        return _skip_result(
            reason="not_configured",
            model=model,
            as_of=as_of,
            headlines_count=len(headlines),
            window_hours=window_hours,
        )
    except BudgetExceeded:
        return _skip_result(
            reason="budget_exceeded",
            model=model,
            as_of=as_of,
            headlines_count=len(headlines),
            window_hours=window_hours,
        )

    output_id = llm_repo.insert_output(
        kind=DIGEST_KIND,
        subject=None,
        as_of=as_of,
        model=model,
        prompt_version=DIGEST_PROMPT_VERSION,
        payload=resolve_draft(result, grouped),
    )
    return {
        "status": "ok",
        "reason": None,
        "model": model,
        "as_of": as_of.isoformat(),
        "prompt_version": DIGEST_PROMPT_VERSION,
        "headlines_count": len(headlines),
        "window_hours": window_hours,
        "output_id": output_id,
    }
