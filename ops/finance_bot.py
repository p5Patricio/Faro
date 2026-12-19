"""Inbound Telegram ingestion for the personal-finance ledger.

Poll -> parse -> write ledger rows -> confirm. Standalone job, launched by
systemd (``faro-finance-bot.service`` / ``faro-finance-bot.timer``), operationally independent
from ``ops/run_local_scheduler.py`` (the ML pipeline's scheduler): different
cadence, different failure shape, own systemd unit.

Only the ingestion pipeline lives here -- no API router, no analytics, no UI
(future work).

Module layout:
- ``ops/finance_bot_replies.py``: pure reply text builders (stdlib only).
- ``ops/finance_bot_parsing.py``: pure message parsing and ledger-row shaping.
- ``ops/finance_bot_handlers.py``: update handling, persistence, and replies.
- ``ops/finance_bot.py``: CLI, polling loop, wiring, and backward-compatible re-exports.

-- Message grammar --------------------------------------------------------

    <amount> [currency] <category_word> [account_word] [free-text notes...]

Free text from a phone keyboard, so parsing is lenient about whitespace and
Spanish accents but explicit about rejection: an unrecognized category never
falls back to a fuzzy guess (task rationale: a wrong silent category guess in
someone's financial ledger is worse than an explicit rejection they can
immediately retry).

The amount may carry a leading ``$`` and thousands commas (``$1,200.50``); a
decimal comma with one or two digits (``120,50``) still works. An optional
currency code right after the amount (``120 mxn comida``) is checked against
the account's currency, never used to override it. Amounts above
``MAX_AMOUNT_UNITS`` are refused with a specific reply.

Income is never inferred from a near-miss: a word one letter away from an
expense word (``rentas`` vs ``renta``) is refused as ambiguous, and income
from rent has its own explicit keyword. Every confirmation names the kind
(gasto/ingreso), the currency and the category that was chosen, so a wrong
guess is visible immediately.

-- Currency ---------------------------------------------------------------

The currency of an entry is the currency of the account it lands in. The
free-text grammar cannot carry an FX rate, so a message that resolves to an
account in a non-base currency (``brain/finance/currency.py::BASE_CURRENCY``)
is rejected with an explanatory reply; those movements are captured in the
app, which asks for the rate. Accepted rows are written with rate 1 and the
base amount, so every ledger aggregate can read them.

-- client_id / idempotency ------------------------------------------------

There is no real client-side app generating a UUID here (the phone just sends
free text to Telegram). ``client_id`` is instead derived *deterministically*
from the Telegram ``update_id`` via ``uuid.uuid5(FINANCE_TELEGRAM_NAMESPACE,
str(update_id))``, so replaying the same update (e.g. after an offset
regression) upserts instead of duplicating -- see
``finance_transactions.client_id``'s unique index in
``db/migrations/0008_personal_finance.sql``. ``FINANCE_TELEGRAM_NAMESPACE`` is
a fixed module-level constant: never swap it for ``uuid.uuid4()``, which would
silently defeat the entire replay-safety design.

-- Cursor / idempotency ----------------------------------------------------

The cursor (``finance_sync_batches.cursor_update_id``) is an optimization to
avoid re-downloading already-seen updates -- it is NOT the correctness
mechanism; the deterministic ``client_id`` above is what makes re-processing
safe regardless of cursor state.

A batch is ``failed`` only when the Telegram *fetch* itself fails
(network/API error): the cursor must not advance so the same offset is
retried next run. Once the fetch succeeds, the batch is ``ok`` (nothing
rejected) or ``partial`` (at least one message failed to parse) and the
cursor advances to ``max(update_id)`` across *every* fetched update --
regardless of type, chat origin, or parse outcome -- because Telegram's
``getUpdates`` offset is a single global per-bot cursor: a single
unparseable or wrong-chat message must never block it forever.

-- Write failures --------------------------------------------------------

The "OK" confirmation is sent only AFTER the row was written. The batch is
written in one statement first; if that fails, each row is retried on its own
so one bad row cannot take the others down. Policy: the cursor still advances
past a row whose write failed (the batch is ``partial``). The failure is
logged and the user is told to resend it, so nothing is lost silently and a
message that can never be stored cannot block the queue (the same rule as an
unparseable message). Resending is safe: ``client_id`` upserts.
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import UTC, datetime
from typing import Any

import psycopg
import requests
from dotenv import load_dotenv

from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository
from ops.finance_bot_handlers import (
    apply_fetched_updates,
    process_updates,
    record_failed_fetch,
    write_rows,
)
from ops.finance_bot_parsing import (
    ACCOUNT_ALIASES,
    CATEGORY_ALIASES,
    DEFAULT_FINANCE_ACCOUNT_NAME,
    FINANCE_TELEGRAM_NAMESPACE,
    MAX_AMOUNT_CENTS,
    MAX_AMOUNT_UNITS,
    FinanceBotConfig,
    MessageRejected,
    ParsedMessage,
    build_transaction_row,
    derive_client_id,
    parse_amount_cents,
    parse_message,
)
from ops.finance_bot_replies import (
    AMBIGUOUS_RENTAS_MESSAGE,
    AMOUNT_TOO_LARGE_MESSAGE,
    CURRENCY_MISMATCH_MESSAGE,
    NON_BASE_ACCOUNT_MESSAGE,
    REJECTION_MESSAGE,
    WRITE_FAILED_MESSAGE,
    format_cents,
    format_reply_texts,
)
from ops.telegram_inbox import fetch_updates
from ops.telegram_notifier import TelegramConfig

_reply_texts = format_reply_texts
_transaction_row = build_transaction_row
_write_rows = write_rows


def run_poll(
    *,
    repository: Any,
    telegram_config: TelegramConfig,
    config: FinanceBotConfig,
    session: Any = requests,
    sleep: Any = time.sleep,
) -> dict[str, Any]:
    """One full poll cycle: read cursor, fetch, parse, batch-write, record
    exactly one ``finance_sync_batches`` row. See module docstring for the
    failed/ok/partial status rules and the cursor-advancement contract.
    """
    started_at = datetime.now(UTC)
    cursor = repository.get_finance_sync_cursor("telegram")
    offset = cursor + 1 if cursor is not None else None

    fetch_result = fetch_updates(telegram_config, offset=offset, session=session)

    if not fetch_result.get("ok"):
        return record_failed_fetch(
            repository=repository,
            fetch_result=fetch_result,
            started_at=started_at,
        )

    updates = fetch_result.get("updates") or []
    return apply_fetched_updates(
        repository=repository,
        updates=updates,
        cursor=cursor,
        started_at=started_at,
        config=config,
        telegram_config=telegram_config,
        session=session,
        sleep=sleep,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Poll Telegram for personal-finance ledger messages and write ledger rows"
    )
    return parser.parse_args()


def main() -> None:
    # `.env` before any config resolution -- this module is launched as a
    # fresh subprocess by `faro-finance-bot.service`, nothing has populated `os.environ`
    # yet (same rationale as `ops/notify_operational_job.py:main`).
    load_dotenv(override=True)
    parse_args()

    telegram_config = TelegramConfig.from_env()
    if telegram_config is None:
        print(json.dumps({"status": "failed", "reason": "missing_telegram_config"}, indent=2))
        return

    config = FinanceBotConfig.from_env()

    try:
        connection = psycopg.connect(LocalPostgresConfig.from_env().dsn, autocommit=True)
    except Exception as error:
        print(json.dumps({"status": "failed", "reason": "database_unavailable", "detail": str(error)}, indent=2))
        return

    try:
        repository = LocalPostgresRepository(connection=connection)
        if repository.finance_spaces_available():
            summary = run_poll(repository=repository, telegram_config=telegram_config, config=config)
        else:
            # Migration 0020 (finance spaces) is not applied yet: skip without
            # touching the cursor. Telegram keeps unconfirmed updates, so the
            # first run after the migration picks them up. The bot always
            # books into the `personal` space (the repository default).
            summary = {"status": "skipped", "reason": "finance_spaces_migration_pending"}
    finally:
        connection.close()

    print(json.dumps(summary, indent=2))


__all__ = [
    "ACCOUNT_ALIASES",
    "AMBIGUOUS_RENTAS_MESSAGE",
    "AMOUNT_TOO_LARGE_MESSAGE",
    "CATEGORY_ALIASES",
    "CURRENCY_MISMATCH_MESSAGE",
    "DEFAULT_FINANCE_ACCOUNT_NAME",
    "FINANCE_TELEGRAM_NAMESPACE",
    "FinanceBotConfig",
    "MAX_AMOUNT_CENTS",
    "MAX_AMOUNT_UNITS",
    "MessageRejected",
    "NON_BASE_ACCOUNT_MESSAGE",
    "ParsedMessage",
    "REJECTION_MESSAGE",
    "WRITE_FAILED_MESSAGE",
    "_reply_texts",
    "_transaction_row",
    "_write_rows",
    "derive_client_id",
    "fetch_updates",
    "format_cents",
    "main",
    "parse_amount_cents",
    "parse_args",
    "parse_message",
    "process_updates",
    "run_poll",
]


if __name__ == "__main__":
    main()
