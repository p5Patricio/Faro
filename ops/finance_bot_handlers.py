"""Update handling, repository persistence, and Telegram reply dispatch for the finance bot."""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

import psycopg
import requests

from brain.finance.currency import BASE_CURRENCY
from ops.finance_bot_parsing import (
    FinanceBotConfig,
    MessageRejected,
    build_transaction_row,
    parse_message,
)
from ops.finance_bot_replies import (
    REJECTION_MESSAGE,
    format_non_base_account_reply,
    format_rejection_reply,
    format_reply_texts,
)
from ops.telegram_notifier import TelegramConfig, send_telegram_message

logger = logging.getLogger(__name__)


def write_rows(repository: Any, rows: list[dict[str, Any]]) -> list[bool]:
    """Persist ``rows`` and say which ones were stored. One batched write
    first (the normal path); if it fails, each row is retried on its own so a
    single bad row cannot take the others down. Failures are logged, never
    raised -- see ``ops/finance_bot.py``'s "Write failures" policy."""
    if not rows:
        return []
    try:
        repository.upsert_finance_transactions(rows)
        return [True] * len(rows)
    except (psycopg.Error, RuntimeError):
        logger.exception("Batched ledger write failed; retrying %d row(s) one by one", len(rows))

    stored: list[bool] = []
    for row in rows:
        try:
            repository.upsert_finance_transactions([row])
            stored.append(True)
        except (psycopg.Error, RuntimeError):
            logger.exception("Ledger write failed for client_id %s", row.get("client_id"))
            stored.append(False)
    return stored


def process_updates(
    updates: list[dict[str, Any]],
    *,
    categories: list[dict[str, Any]],
    accounts: list[dict[str, Any]],
    config: FinanceBotConfig,
    telegram_config: TelegramConfig,
    session: Any = requests,
    sleep: Any = time.sleep,
) -> dict[str, Any]:
    """Process one poll's worth of updates: parse, collect rows to persist,
    and reply to the allowed chat -- with rejections only. Never touches the
    database itself: ``run_poll`` writes ``rows`` and only then sends each
    row's reply from ``replies`` (``(confirmation, failure)`` pairs aligned
    with ``rows``). ``applied_count`` here means "accepted for writing".
    """
    rows: list[dict[str, Any]] = []
    replies: list[tuple[str, str]] = []
    applied_count = 0
    rejected_count = 0
    max_update_id: int | None = None

    for update in updates:
        update_id = update.get("update_id")
        if update_id is not None:
            max_update_id = update_id if max_update_id is None else max(max_update_id, update_id)

        message = update.get("message")
        if not message or not message.get("text"):
            # edited_message / channel_post / callback_query / textless
            # messages: silently skipped, but already counted toward the
            # cursor above.
            continue

        chat = message.get("chat") or {}
        if str(chat.get("id")) != telegram_config.chat_id:
            # Chat-id allowlist is the only auth -- silently skip anything
            # from another chat, no reply, no error.
            continue

        text = message["text"]
        try:
            parsed = parse_message(
                text,
                categories=categories,
                accounts=accounts,
                default_account_name=config.default_account_name,
            )
        except MessageRejected as rejection:
            rejected_count += 1
            send_telegram_message(
                format_rejection_reply(rejection.reply), telegram_config, session=session, sleep=sleep
            )
            continue

        if parsed is None:
            rejected_count += 1
            send_telegram_message(
                format_rejection_reply(REJECTION_MESSAGE), telegram_config, session=session, sleep=sleep
            )
            continue

        if parsed.currency != BASE_CURRENCY:
            rejected_count += 1
            send_telegram_message(
                format_non_base_account_reply(
                    account_name=parsed.account_name,
                    currency=parsed.currency,
                    base_currency=BASE_CURRENCY,
                ),
                telegram_config,
                session=session,
                sleep=sleep,
            )
            continue

        occurred_at = datetime.fromtimestamp(message["date"], tz=UTC)
        rows.append(
            build_transaction_row(parsed, update_id=update["update_id"], occurred_at=occurred_at, raw_text=text)
        )
        applied_count += 1
        replies.append(format_reply_texts(parsed))

    return {
        "rows": rows,
        "replies": replies,
        "received_count": len(updates),
        "applied_count": applied_count,
        "rejected_count": rejected_count,
        "max_update_id": max_update_id,
    }


def record_failed_fetch(
    *,
    repository: Any,
    fetch_result: dict[str, Any],
    started_at: datetime,
) -> dict[str, Any]:
    """Record a failed Telegram fetch without advancing the sync cursor."""
    repository.insert_finance_sync_batch(
        source="telegram",
        cursor_update_id=None,
        received_count=0,
        applied_count=0,
        rejected_count=0,
        status="failed",
        error_reason=fetch_result.get("detail") or fetch_result.get("reason"),
        details={"reason": fetch_result.get("reason")},
        started_at=started_at,
        finished_at=datetime.now(UTC),
    )
    return {"status": "failed", "reason": fetch_result.get("reason")}


def apply_fetched_updates(
    *,
    repository: Any,
    updates: list[dict[str, Any]],
    cursor: int | None,
    started_at: datetime,
    config: FinanceBotConfig,
    telegram_config: TelegramConfig,
    session: Any = requests,
    sleep: Any = time.sleep,
) -> dict[str, Any]:
    """Parse fetched updates, write rows, dispatch replies, and record the batch."""
    categories = repository.get_finance_categories()
    accounts = repository.get_finance_accounts()

    summary = process_updates(
        updates,
        categories=categories,
        accounts=accounts,
        config=config,
        telegram_config=telegram_config,
        session=session,
        sleep=sleep,
    )

    stored = write_rows(repository, summary["rows"])
    # "OK" only after the write: a row that was not stored gets the failure
    # reply instead, and the cursor advances past it anyway (module docstring).
    for was_stored, (confirmation, failure) in zip(stored, summary["replies"], strict=True):
        send_telegram_message(
            confirmation if was_stored else failure, telegram_config, session=session, sleep=sleep
        )
    applied_count = sum(stored)
    write_failed_count = len(stored) - applied_count

    status = "ok" if summary["rejected_count"] == 0 and write_failed_count == 0 else "partial"
    cursor_update_id = summary["max_update_id"] if summary["max_update_id"] is not None else cursor

    repository.insert_finance_sync_batch(
        source="telegram",
        cursor_update_id=cursor_update_id,
        received_count=summary["received_count"],
        applied_count=applied_count,
        rejected_count=summary["rejected_count"],
        status=status,
        error_reason="ledger_write_failed" if write_failed_count else None,
        details={"write_failed_count": write_failed_count} if write_failed_count else {},
        started_at=started_at,
        finished_at=datetime.now(UTC),
    )

    return {
        "status": status,
        "received_count": summary["received_count"],
        "applied_count": applied_count,
        "rejected_count": summary["rejected_count"],
        "write_failed_count": write_failed_count,
        "cursor_update_id": cursor_update_id,
    }
