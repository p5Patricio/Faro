"""Scheduled-job status and Telegram notification rule endpoints."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException

from api.routers.dashboard_common import get_dashboard_repository, get_now, run_db
from api.schemas import NotificationRuleTogglePayload
from api.services.dashboard import (
    build_system_jobs_response,
    build_telegram_status_response,
    format_notification_rule,
    last_backup_at,
)
from collector.dashboard_repository import DashboardRepository

router = APIRouter()


@router.get("/system/jobs")
def get_system_jobs(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
    now: datetime = Depends(get_now),
):
    last_runs = run_db(
        repository,
        endpoint="get_system_jobs",
        subject="el historial de tareas programadas",
        action=lambda repo: repo.get_job_last_runs(),
    )
    last_runs["daily_backup"] = last_backup_at(os.getenv("FARO_BACKUP_DIR"))
    return build_system_jobs_response(last_runs, now=now)


@router.get("/telegram/status")
def get_telegram_status(
    repository: DashboardRepository | None = Depends(get_dashboard_repository),
):
    status = run_db(
        repository,
        endpoint="get_telegram_status",
        subject="el estado del bot de Telegram",
        action=lambda repo: repo.get_telegram_status(),
    )
    # Presence check only -- never echo or serialize TELEGRAM_BOT_TOKEN.
    configured = bool((os.getenv("TELEGRAM_BOT_TOKEN") or "").strip())
    return build_telegram_status_response(status, configured=configured, now=datetime.now(tz=UTC))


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

    updated = run_db(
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
    return format_notification_rule(updated)
