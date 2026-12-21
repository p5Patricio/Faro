"""Pure schedule math, formatting, and response builders for the home dashboard and system status."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

MEXICO_TZ = ZoneInfo("America/Mexico_City")
SPARKLINE_LIMIT = 30
_PCT_QUANT = Decimal("0.01")


@dataclass(frozen=True)
class ScheduledJobSpec:
    key: str
    label: str
    schedule_text: str
    kind: Literal["daily", "weekly", "interval_minutes", "hourly_window"]
    hour: int | None = None
    minute: int | None = None
    weekday: int | None = None  # Python convention: Monday=0 .. Sunday=6
    interval_minutes: int | None = None
    start_hour: int | None = None
    end_hour: int | None = None
    hour_step: int = 1


# Single source of truth for `GET /api/system/jobs`. Mirrors the systemd timers
# in `ops/linux/systemd/`. `last_run_at` sources (in `DashboardRepository`):
#   - daily_cycle           -> max(predictions.created_at)
#   - weekly_retrain        -> max(model_runs.created_at)
#   - fundamental_ingestion -> max(coalesce(finished_at, started_at)) on ingestion_runs (source='sec_edgar')
#   - news_ingestion        -> max(news_headlines.ingested_at)
#   - telegram_bot_sync     -> max(coalesce(finished_at, started_at)) on finance_sync_batches (source='telegram')
#   - daily_analysis        -> max(llm_outputs.created_at) where kind='daily_analysis'
#   - news_digest           -> max(llm_outputs.created_at) where kind='news_digest'
#   - daily_backup          -> None (ops/backup_db.py writes only to local disk, not Postgres)
SCHEDULED_JOBS: tuple[ScheduledJobSpec, ...] = (
    ScheduledJobSpec("daily_cycle", "Ciclo diario", "Todos los días a las 06:20", "daily", hour=6, minute=20),
    ScheduledJobSpec(
        "weekly_retrain", "Reentrenamiento semanal", "Domingos a las 06:40", "weekly", weekday=6, hour=6, minute=40
    ),
    ScheduledJobSpec(
        "fundamental_ingestion",
        "Ingesta de fundamentales",
        "Lunes a las 05:40",
        "weekly",
        weekday=0,
        hour=5,
        minute=40,
    ),
    ScheduledJobSpec(
        "news_ingestion",
        "Ingesta de noticias",
        "Cada hora de 06:05 a 23:05",
        "hourly_window",
        start_hour=6,
        end_hour=23,
        minute=5,
    ),
    ScheduledJobSpec(
        "telegram_bot_sync", "Sincronización del bot", "Cada 15 minutos", "interval_minutes", interval_minutes=15
    ),
    ScheduledJobSpec(
        "daily_analysis", "Análisis diario (IA)", "Todos los días a las 07:30", "daily", hour=7, minute=30
    ),
    ScheduledJobSpec(
        "news_digest",
        "Resumen de noticias (IA)",
        "Cada 2 horas de 07:15 a 23:15",
        "hourly_window",
        start_hour=7,
        end_hour=23,
        minute=15,
        hour_step=2,
    ),
    ScheduledJobSpec("daily_backup", "Respaldo diario", "Todos los días a las 21:00", "daily", hour=21, minute=0),
)

NOTIFICATION_RULE_LABELS: dict[str, str] = {
    "job_failure": "Fallo de tarea programada",
    "signal_transition": "Cambio de señal",
    "model_degradation": "Degradación del modelo",
    "stale_data": "Datos desactualizados",
}


def isoformat_or_none(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def decimal_or_none(raw: str | None) -> Decimal | None:
    return Decimal(raw) if raw is not None else None


def pct_change(current: Decimal, previous: Decimal) -> str | None:
    if previous <= 0:
        return None
    pct = ((current - previous) / previous) * Decimal("100")
    return str(pct.quantize(_PCT_QUANT, rounding=ROUND_HALF_UP))


def compute_next_run_at(job: ScheduledJobSpec, now: datetime) -> datetime:
    """Pure next-fire calculation in ``America/Mexico_City`` strictly after ``now``."""
    local_now = now.replace(tzinfo=MEXICO_TZ) if now.tzinfo is None else now.astimezone(MEXICO_TZ)

    if job.kind == "daily":
        assert job.hour is not None and job.minute is not None
        d = local_now.date()
        candidate = datetime(d.year, d.month, d.day, job.hour, job.minute, tzinfo=MEXICO_TZ)
        if candidate <= local_now:
            d = d + timedelta(days=1)
            candidate = datetime(d.year, d.month, d.day, job.hour, job.minute, tzinfo=MEXICO_TZ)
        return candidate

    if job.kind == "weekly":
        assert job.weekday is not None and job.hour is not None and job.minute is not None
        d = local_now.date() + timedelta(days=(job.weekday - local_now.weekday()) % 7)
        candidate = datetime(d.year, d.month, d.day, job.hour, job.minute, tzinfo=MEXICO_TZ)
        if candidate <= local_now:
            d = d + timedelta(days=7)
            candidate = datetime(d.year, d.month, d.day, job.hour, job.minute, tzinfo=MEXICO_TZ)
        return candidate

    if job.kind == "interval_minutes":
        assert job.interval_minutes is not None and job.interval_minutes > 0
        floored = (local_now.minute // job.interval_minutes) * job.interval_minutes
        return local_now.replace(minute=floored, second=0, microsecond=0) + timedelta(minutes=job.interval_minutes)

    if job.kind == "hourly_window":
        assert (
            job.start_hour is not None
            and job.end_hour is not None
            and job.minute is not None
            and 0 <= job.start_hour <= job.end_hour <= 23
            and job.hour_step > 0
        )
        d = local_now.date()
        for hour in range(job.start_hour, job.end_hour + 1, job.hour_step):
            candidate = datetime(d.year, d.month, d.day, hour, job.minute, tzinfo=MEXICO_TZ)
            if candidate > local_now:
                return candidate
        tomorrow = d + timedelta(days=1)
        return datetime(tomorrow.year, tomorrow.month, tomorrow.day, job.start_hour, job.minute, tzinfo=MEXICO_TZ)

    raise ValueError(f"Unsupported schedule kind: {job.kind}")


def format_signal(row: dict[str, Any]) -> dict[str, Any]:
    conf = decimal_or_none(row.get("confidence"))
    exp_ret = decimal_or_none(row.get("expected_return"))
    return {
        "ticker": row["ticker"],
        "name": row["name"] or row["ticker"],
        "asset_class": (row.get("asset_class") or "unknown").lower(),
        "signal": str(row["action"]).strip().upper(),
        "confidence": float(conf) if conf is not None else None,
        "expected_return": float(exp_ret) if exp_ret is not None else None,
        "predicted_at": isoformat_or_none(row.get("predicted_at")),
    }


def signed_strength(row: dict[str, Any]) -> Decimal:
    """Signed directional strength for ranking predictions.

    Column choice: ``brain/inference.py::predict_actions`` (invoked by
    ``brain/inference_job.py`` via ``brain/promotion.py``) always writes
    ``expected_return = None``; the populated outputs are ``action``
    (``BUY``/``HOLD``/``SELL``) and ``confidence`` (winning-class probability).
    We therefore rank ``promising`` (``BUY``) and ``discard`` (``SELL``) by
    ``confidence`` descending (strongest conviction first), using
    ``expected_return`` only as tie-breaker when present.
    """
    action = str(row["action"]).strip().upper()
    confidence = decimal_or_none(row.get("confidence")) or Decimal("0")
    if action == "BUY":
        return confidence
    if action == "SELL":
        return -confidence
    return Decimal("0")


def format_notification_rule(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "kind": row["rule_type"],
        "name": NOTIFICATION_RULE_LABELS.get(row["rule_type"], row["rule_type"]),
        "enabled": bool(row["is_active"]),
    }


def build_signals_response(rows: list[dict[str, Any]], *, limit: int, now: datetime) -> dict[str, Any]:
    as_of = now.isoformat()
    if not rows:
        return {
            "as_of": as_of,
            "data_sufficient": False,
            "reason": "Aún no hay predicciones disponibles; ejecuta el ciclo diario de análisis.",
            "promising": [],
            "discard": [],
            "crypto": [],
        }

    non_crypto = [r for r in rows if (r.get("asset_class") or "").strip().lower() != "crypto"]
    crypto_rows = [r for r in rows if (r.get("asset_class") or "").strip().lower() == "crypto"]

    buys = sorted(
        (r for r in non_crypto if str(r["action"]).strip().upper() == "BUY"),
        key=lambda r: (
            -(decimal_or_none(r.get("confidence")) or Decimal("0")),
            -(decimal_or_none(r.get("expected_return")) or Decimal("-Infinity")),
            r["ticker"],
        ),
    )
    sells = sorted(
        (r for r in non_crypto if str(r["action"]).strip().upper() == "SELL"),
        key=lambda r: (
            -(decimal_or_none(r.get("confidence")) or Decimal("0")),
            decimal_or_none(r.get("expected_return")) or Decimal("Infinity"),
            r["ticker"],
        ),
    )
    crypto_rows.sort(key=lambda r: (-signed_strength(r), r["ticker"]))

    return {
        "as_of": as_of,
        "data_sufficient": True,
        "reason": None,
        "promising": [format_signal(r) for r in buys[:limit]],
        "discard": [format_signal(r) for r in sells[:limit]],
        "crypto": [format_signal(r) for r in crypto_rows],
    }


def build_crypto_response(series_list: list[dict[str, Any]], *, now: datetime) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    for entry in series_list:
        closes: list[tuple[datetime, Decimal]] = entry["closes"]
        if not closes:
            items.append({
                "ticker": entry["ticker"], "name": entry["name"], "last_close": None,
                "change_1d_pct": None, "change_7d_pct": None, "as_of": None, "sparkline": [],
            })
            continue
        latest_ts, latest_close = closes[-1]
        items.append({
            "ticker": entry["ticker"],
            "name": entry["name"],
            "last_close": format(latest_close, "f"),
            "change_1d_pct": pct_change(latest_close, closes[-2][1]) if len(closes) >= 2 else None,
            # Daily bars: 7 days prior is 7 bars before the latest close (index -8).
            "change_7d_pct": pct_change(latest_close, closes[-8][1]) if len(closes) >= 8 else None,
            "as_of": latest_ts.isoformat(),
            "sparkline": [format(close, "f") for _, close in closes],
        })

    has_prices = any(item["last_close"] is not None for item in items)
    return {
        "as_of": now.isoformat(),
        "data_sufficient": has_prices,
        "reason": None
        if has_prices
        else "Aún no hay precios registrados para criptomonedas; ejecuta el ciclo diario de recolección.",
        "items": items,
    }


def normalize_headline(headline: str) -> str:
    """Normalize a news headline for case- and whitespace-insensitive deduplication."""
    return " ".join(headline.split()).casefold()


def filter_article_url(url: str | None) -> str | None:
    """Return an http(s) article URL, rejecting Finnhub API endpoints (`finnhub.io/api/...`)."""
    if not url:
        return None
    trimmed = url.strip()
    if not trimmed:
        return None
    parsed = urlsplit(trimmed)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None
    host = (parsed.hostname or "").lower()
    path = parsed.path.lower()
    if (host == "finnhub.io" or host.endswith(".finnhub.io")) and (path == "/api" or path.startswith("/api/")):
        return None
    return trimmed


def _published_sort_key(value: datetime | None) -> tuple[int, str]:
    if value is None:
        return (0, "")
    return (1, value.isoformat())


def group_news_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse duplicate headlines (case/whitespace-insensitive) preserving newest-first order."""
    grouped: dict[str, dict[str, Any]] = {}
    source_keys: dict[str, set[str]] = {}
    ticker_keys: dict[str, set[str]] = {}
    order: list[str] = []

    for row in rows:
        raw_headline = str(row.get("headline") or "").strip()
        key = normalize_headline(raw_headline)
        if not key:
            continue

        ticker_raw = str(row.get("ticker") or "").strip()
        source_raw = str(row.get("source") or "").strip()
        safe_url = filter_article_url(row.get("url"))
        published_at = row.get("published_at")
        score = row.get("sentiment_score")
        label = row.get("sentiment_label")

        if key not in grouped:
            order.append(key)
            grouped[key] = {
                "ticker": ticker_raw,
                "tickers": [],
                "headline": raw_headline,
                "source": None,
                "sources": [],
                "url": safe_url,
                "published_at": published_at,
                "sentiment_score": score,
                "sentiment_label": label,
            }
            source_keys[key] = set()
            ticker_keys[key] = set()
        else:
            entry = grouped[key]
            if entry["url"] is None and safe_url is not None:
                entry["url"] = safe_url
            if _published_sort_key(published_at) > _published_sort_key(entry["published_at"]):
                entry["published_at"] = published_at
            if entry["sentiment_label"] is None and entry["sentiment_score"] is None and (
                label is not None or score is not None
            ):
                entry["sentiment_score"] = score
                entry["sentiment_label"] = label

        entry = grouped[key]
        if ticker_raw:
            norm_ticker = ticker_raw.upper()
            if norm_ticker not in ticker_keys[key]:
                ticker_keys[key].add(norm_ticker)
                entry["tickers"].append(norm_ticker)
        if source_raw:
            norm_source = source_raw.casefold()
            if norm_source not in source_keys[key]:
                source_keys[key].add(norm_source)
                entry["sources"].append(source_raw)

    result: list[dict[str, Any]] = []
    for key in order:
        entry = grouped[key]
        sources = entry["sources"]
        result.append(
            {
                "ticker": entry["ticker"],
                "tickers": entry["tickers"],
                "headline": entry["headline"],
                "source": sources[0] if sources else None,
                "sources": sources,
                "url": entry["url"],
                "published_at": isoformat_or_none(entry["published_at"]),
                "sentiment_score": entry["sentiment_score"],
                "sentiment_label": entry["sentiment_label"],
            }
        )
    return result


def build_news_response(
    rows: list[dict[str, Any]],
    sentiment_summary: dict[str, Any],
    *,
    table_has_rows: bool,
    normalized_ticker: str | None,
    finnhub_configured: bool,
    now: datetime,
    limit: int | None = None,
) -> dict[str, Any]:
    items = group_news_rows(rows)
    if limit is not None:
        items = items[:limit]

    if not table_has_rows:
        data_sufficient = False
        reason: str | None = (
            "Aún no hay noticias almacenadas. Configura la variable de entorno "
            "FINNHUB_API_KEY para habilitar la ingesta de noticias."
            if not finnhub_configured
            else "Aún no hay noticias almacenadas. Verifica que FINNHUB_API_KEY esté "
            "configurada correctamente y ejecuta la ingesta de noticias."
        )
    elif not items:
        data_sufficient = False
        reason = f"No hay noticias recientes registradas para {normalized_ticker}."
    else:
        data_sufficient = True
        reason = None

    return {
        "as_of": now.isoformat(),
        "data_sufficient": data_sufficient,
        "reason": reason,
        "configured": finnhub_configured,
        "items": items,
        "sentiment_summary": sentiment_summary,
    }


def build_system_jobs_response(last_runs: dict[str, datetime | None], *, now: datetime) -> dict[str, Any]:
    local_now = now.replace(tzinfo=MEXICO_TZ) if now.tzinfo is None else now.astimezone(MEXICO_TZ)
    return {
        "as_of": local_now.isoformat(),
        "timezone": str(MEXICO_TZ),
        "data_sufficient": True,
        "reason": None,
        "jobs": [
            {
                "key": job.key,
                "label": job.label,
                "schedule_text": job.schedule_text,
                "next_run_at": compute_next_run_at(job, now).isoformat(),
                "last_run_at": isoformat_or_none(last_runs.get(job.key)),
            }
            for job in SCHEDULED_JOBS
        ],
    }


def build_telegram_status_response(
    status: dict[str, Any], *, configured: bool, now: datetime
) -> dict[str, Any]:
    rules = [format_notification_rule(r) for r in status["notification_rules"]]
    recent = [
        {
            "created_at": isoformat_or_none(n["fired_at"]),
            "kind": n["rule_type"],
            "title": n["title"],
            "status": n["status"],
        }
        for n in status["recent_notifications"]
    ]
    last_sync_at = isoformat_or_none(status["last_sync_at"])
    if not configured:
        data_sufficient = False
        reason: str | None = "El bot de Telegram no está configurado; define TELEGRAM_BOT_TOKEN en el entorno."
    elif last_sync_at is None and not recent:
        data_sufficient = False
        reason = "El bot de Telegram está configurado, pero aún no registra sincronizaciones ni alertas."
    else:
        data_sufficient = True
        reason = None

    return {
        "as_of": now.isoformat(),
        "data_sufficient": data_sufficient,
        "reason": reason,
        "configured": configured,
        "last_sync_at": last_sync_at,
        "syncs_last_7d": status["syncs_last_7d"],
        "messages_imported_last_7d": status["messages_imported_last_7d"],
        "notification_rules": rules,
        "recent_notifications": recent,
    }
