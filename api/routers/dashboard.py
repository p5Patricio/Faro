"""Read-only summary endpoints for the home dashboard, news/sentiment feed,
scheduled-job counter, and Telegram status page (mounted at ``/api`` by
``api/main.py``).

No demo/synthetic fallback (mirrors ``api/routers/finance.py``): DB errors
answer 503 in clear Spanish text; missing data answers 200 with
``data_sufficient: false`` and a neutral Mexican Spanish ``reason``. Prices and
percentages use ``Decimal`` and travel as strings (never float).

Import-order note: imports ``get_repository`` from ``api.main``; always enter
through ``api.main``.
"""

from __future__ import annotations

import logging
import os
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, StrictBool

from api.main import get_repository
from collector.dashboard_repository import DashboardRepository
from collector.local_repository import LocalPostgresRepository

router = APIRouter()
logger = logging.getLogger("faro.api")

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


# Single source of truth for `GET /api/system/jobs`. Mirrors the systemd timers
# in `ops/linux/systemd/`. `last_run_at` sources (in `DashboardRepository`):
#   - daily_cycle           -> max(predictions.created_at)
#   - weekly_retrain        -> max(model_runs.created_at)
#   - fundamental_ingestion -> max(coalesce(finished_at, started_at)) on ingestion_runs (source='sec_edgar')
#   - news_ingestion        -> max(news_headlines.ingested_at)
#   - telegram_bot_sync     -> max(coalesce(finished_at, started_at)) on finance_sync_batches (source='telegram')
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
    ScheduledJobSpec("daily_backup", "Respaldo diario", "Todos los días a las 21:00", "daily", hour=21, minute=0),
)

_NOTIFICATION_RULE_LABELS: dict[str, str] = {
    "job_failure": "Fallo de tarea programada",
    "signal_transition": "Cambio de señal",
    "model_degradation": "Degradación del modelo",
    "stale_data": "Datos desactualizados",
}


def get_dashboard_repository(
    repository: LocalPostgresRepository | None = Depends(get_repository),
) -> DashboardRepository | None:
    if repository is None:
        return None
    return DashboardRepository(pool=repository.pool, connection=repository.connection)


def get_now() -> datetime:
    """Clock dependency so HTTP tests can inject a fixed reference timestamp."""
    return datetime.now(tz=UTC)


def _run_db[T](
    repository: DashboardRepository | None,
    *,
    endpoint: str,
    subject: str,
    action: Callable[[DashboardRepository], T],
) -> T:
    if repository is None:
        raise HTTPException(status_code=503, detail=f"Base de datos no disponible para {subject}")
    try:
        return action(repository)
    except RuntimeError as error:
        logger.warning("endpoint=%s database error: %s: %s", endpoint, type(error).__name__, error)
        raise HTTPException(status_code=503, detail=f"No se pudo consultar {subject}") from None


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _decimal_or_none(raw: str | None) -> Decimal | None:
    return Decimal(raw) if raw is not None else None


def _pct_change(current: Decimal, previous: Decimal) -> str | None:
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
        )
        d = local_now.date()
        for hour in range(job.start_hour, job.end_hour + 1):
            candidate = datetime(d.year, d.month, d.day, hour, job.minute, tzinfo=MEXICO_TZ)
            if candidate > local_now:
                return candidate
        tomorrow = d + timedelta(days=1)
        return datetime(tomorrow.year, tomorrow.month, tomorrow.day, job.start_hour, job.minute, tzinfo=MEXICO_TZ)

    raise ValueError(f"Unsupported schedule kind: {job.kind}")


def _format_signal(row: dict[str, Any]) -> dict[str, Any]:
    conf = _decimal_or_none(row.get("confidence"))
    exp_ret = _decimal_or_none(row.get("expected_return"))
    return {
        "ticker": row["ticker"],
        "name": row["name"] or row["ticker"],
        "asset_class": (row.get("asset_class") or "unknown").lower(),
        "signal": str(row["action"]).strip().upper(),
        "confidence": float(conf) if conf is not None else None,
        "expected_return": float(exp_ret) if exp_ret is not None else None,
        "predicted_at": _iso(row.get("predicted_at")),
    }


def _signed_strength(row: dict[str, Any]) -> Decimal:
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
    confidence = _decimal_or_none(row.get("confidence")) or Decimal("0")
    if action == "BUY":
        return confidence
    if action == "SELL":
        return -confidence
    return Decimal("0")


@router.get("/dashboard/signals")
def get_dashboard_signals(
    limit: int = Query(default=5, ge=1, le=50),
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    rows = _run_db(
        repository,
        endpoint="get_dashboard_signals",
        subject="las señales de predicción",
        action=lambda repo: repo.get_latest_predictions(),
    )
    as_of = datetime.now(tz=UTC).isoformat()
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
            -(_decimal_or_none(r.get("confidence")) or Decimal("0")),
            -(_decimal_or_none(r.get("expected_return")) or Decimal("-Infinity")),
            r["ticker"],
        ),
    )
    sells = sorted(
        (r for r in non_crypto if str(r["action"]).strip().upper() == "SELL"),
        key=lambda r: (
            -(_decimal_or_none(r.get("confidence")) or Decimal("0")),
            _decimal_or_none(r.get("expected_return")) or Decimal("Infinity"),
            r["ticker"],
        ),
    )
    crypto_rows.sort(key=lambda r: (-_signed_strength(r), r["ticker"]))

    return {
        "as_of": as_of,
        "data_sufficient": True,
        "reason": None,
        "promising": [_format_signal(r) for r in buys[:limit]],
        "discard": [_format_signal(r) for r in sells[:limit]],
        "crypto": [_format_signal(r) for r in crypto_rows],
    }


@router.get("/dashboard/crypto")
def get_dashboard_crypto(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    series_list = _run_db(
        repository,
        endpoint="get_dashboard_crypto",
        subject="los precios de criptomonedas",
        action=lambda repo: repo.get_crypto_price_series(sparkline_limit=SPARKLINE_LIMIT),
    )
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
            "change_1d_pct": _pct_change(latest_close, closes[-2][1]) if len(closes) >= 2 else None,
            # Daily bars: 7 days prior is 7 bars before the latest close (index -8).
            "change_7d_pct": _pct_change(latest_close, closes[-8][1]) if len(closes) >= 8 else None,
            "as_of": latest_ts.isoformat(),
            "sparkline": [format(close, "f") for _, close in closes],
        })

    has_prices = any(item["last_close"] is not None for item in items)
    return {
        "as_of": datetime.now(tz=UTC).isoformat(),
        "data_sufficient": has_prices,
        "reason": None
        if has_prices
        else "Aún no hay precios registrados para criptomonedas; ejecuta el ciclo diario de recolección.",
        "items": items,
    }


@router.get("/news")
def get_news(
    limit: int = Query(default=20, ge=1, le=100),
    ticker: str | None = Query(default=None),
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    normalized_ticker = ticker.strip().upper() if ticker and ticker.strip() else None
    rows, sentiment_summary, table_has_rows = _run_db(
        repository,
        endpoint="get_news",
        subject="las noticias",
        action=lambda repo: repo.get_recent_news(limit=limit, ticker=normalized_ticker),
    )
    # Presence check only -- never echo the API key value.
    finnhub_configured = bool((os.getenv("FINNHUB_API_KEY") or "").strip())
    items = [
        {
            "ticker": r["ticker"],
            "headline": r["headline"],
            "source": r["source"],
            "url": r["url"],
            "published_at": _iso(r["published_at"]),
            "sentiment_score": r["sentiment_score"],
            "sentiment_label": r["sentiment_label"],
        }
        for r in rows
    ]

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
        "as_of": datetime.now(tz=UTC).isoformat(),
        "data_sufficient": data_sufficient,
        "reason": reason,
        "configured": finnhub_configured,
        "items": items,
        "sentiment_summary": sentiment_summary,
    }


@router.get("/system/jobs")
def get_system_jobs(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
    now: datetime = Depends(get_now),
):
    last_runs = _run_db(
        repository,
        endpoint="get_system_jobs",
        subject="el historial de tareas programadas",
        action=lambda repo: repo.get_job_last_runs(),
    )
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
                "last_run_at": _iso(last_runs.get(job.key)),
            }
            for job in SCHEDULED_JOBS
        ],
    }


class NotificationRuleTogglePayload(BaseModel):
    enabled: StrictBool


def _format_notification_rule(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "kind": row["rule_type"],
        "name": _NOTIFICATION_RULE_LABELS.get(row["rule_type"], row["rule_type"]),
        "enabled": bool(row["is_active"]),
    }


@router.get("/telegram/status")
def get_telegram_status(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    status = _run_db(
        repository,
        endpoint="get_telegram_status",
        subject="el estado del bot de Telegram",
        action=lambda repo: repo.get_telegram_status(),
    )
    # Presence check only -- never echo or serialize TELEGRAM_BOT_TOKEN.
    configured = bool((os.getenv("TELEGRAM_BOT_TOKEN") or "").strip())
    rules = [_format_notification_rule(r) for r in status["notification_rules"]]
    recent = [
        {
            "created_at": _iso(n["fired_at"]),
            "kind": n["rule_type"],
            "title": n["title"],
            "status": n["status"],
        }
        for n in status["recent_notifications"]
    ]
    last_sync_at = _iso(status["last_sync_at"])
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
        "as_of": datetime.now(tz=UTC).isoformat(),
        "data_sufficient": data_sufficient,
        "reason": reason,
        "configured": configured,
        "last_sync_at": last_sync_at,
        "syncs_last_7d": status["syncs_last_7d"],
        "messages_imported_last_7d": status["messages_imported_last_7d"],
        "notification_rules": rules,
        "recent_notifications": recent,
    }


@router.put("/telegram/rules/{rule_id}")
def update_telegram_notification_rule(
    rule_id: str,
    payload: NotificationRuleTogglePayload,
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    try:
        normalized_id = str(uuid.UUID(rule_id))
    except ValueError:
        raise HTTPException(
            status_code=404,
            detail="No se encontró la regla de notificación solicitada.",
        ) from None

    updated = _run_db(
        repository,
        endpoint="update_telegram_notification_rule",
        subject="las reglas de notificación de Telegram",
        action=lambda repo: repo.set_telegram_notification_rule_enabled(
            normalized_id, payload.enabled
        ),
    )
    if updated is None:
        raise HTTPException(
            status_code=404,
            detail="No se encontró la regla de notificación solicitada.",
        )
    return _format_notification_rule(updated)
