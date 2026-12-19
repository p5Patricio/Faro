"""Pure message parsing and ledger-row shaping for the personal-finance Telegram bot.

No database, network, or ``dotenv`` imports -- safe to import and test in
complete isolation. Amounts are handled strictly as integer cents.
"""

from __future__ import annotations

import os
import re
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from brain.finance.currency import normalize_currency, resolve_fx_and_base
from ops.finance_bot_replies import (
    AMBIGUOUS_RENTAS_MESSAGE,
    AMOUNT_TOO_LARGE_MESSAGE,
    CURRENCY_MISMATCH_MESSAGE,
)

# Fixed, never regenerated -- see `ops/finance_bot.py` docstring's
# "client_id / idempotency" section. Any constant UUID literal works; this one
# has no other meaning.
FINANCE_TELEGRAM_NAMESPACE = uuid.UUID("6f1f9a9e-8f3a-4b8e-9c2d-2a6f7e6b1a10")

DEFAULT_FINANCE_ACCOUNT_NAME = "Efectivo"

# Largest amount one message may book (in the account's currency). Far below
# the `bigint` cents columns' limit (BIGINT_MAX cents), so a typo such as an
# extra run of digits is refused instead of crashing the write.
MAX_AMOUNT_UNITS = 1_000_000_000
MAX_AMOUNT_CENTS = MAX_AMOUNT_UNITS * 100

# Whole part, optional 1-2 digit decimal (`.` or `,`) -- `120`, `150.5`, `120,50`.
_PLAIN_AMOUNT_PATTERN = re.compile(r"^([0-9]+)(?:[.,]([0-9]{1,2}))?$")
# Comma-grouped thousands with an optional `.` decimal -- `1,200`, `1,200.50`.
_GROUPED_AMOUNT_PATTERN = re.compile(r"^([0-9]{1,3}(?:,[0-9]{3})+)(?:\.([0-9]{1,2}))?$")

# Currency codes recognised right after the amount. Deliberately a short
# closed list: a three-letter category word such as "luz" or "gas" must never
# be mistaken for a currency.
_CURRENCY_WORDS: dict[str, str] = {"mxn": "MXN", "usd": "USD", "eur": "EUR"}

# Category aliases: common free-text words -> `finance_categories.slug`.
# Keys are lowercase and accent-free (matched against an accent-stripped,
# lowercased token -- see `_strip_accents`). Grouped by slug to mirror the
# spec's presentation. Income keywords are explicit and never a near-miss of
# an expense keyword: "renta" is the expense (vivienda), "ingreso-renta" the
# income, and the one-letter-apart "rentas" is refused as ambiguous (see
# `_AMBIGUOUS_CATEGORY_WORDS`).
_CATEGORY_ALIAS_GROUPS: dict[str, tuple[str, ...]] = {
    "alimentacion": ("comida", "alimentos", "super", "mercado", "almuerzo", "cena", "desayuno", "restaurante"),
    "transporte": ("uber", "taxi", "gasolina", "gas", "camion", "metro", "transporte", "pasaje"),
    "vivienda": ("renta", "hipoteca", "casa", "alquiler"),
    "servicios": ("luz", "agua", "internet", "telefono", "celular", "cable"),
    "salud": ("doctor", "medico", "farmacia", "medicina", "dentista"),
    "educacion-hijos": ("escuela", "colegiatura", "utiles", "colegio"),
    "entretenimiento": ("netflix", "spotify", "cine", "salida", "streaming"),
    "ropa": ("ropa", "zapatos", "calzado"),
    "ahorro-inversion": ("ahorro", "inversion", "invertir"),
    "sueldo": ("sueldo", "nomina", "salario"),
    "honorarios": ("honorarios", "freelance"),
    "rentas": ("ingreso-renta",),
    "dividendos": ("dividendos",),
    "ganancias-inversion": ("ganancia", "ganancias"),
    # "otros-ingresos" deliberately has no aliases: exact slug match only,
    # ambiguous otherwise with the expense category "otros".
}

# Words that would silently flip an expense into an income (or back) by one
# letter. Refused with a specific reply instead of guessed.
_AMBIGUOUS_CATEGORY_WORDS: dict[str, str] = {"rentas": AMBIGUOUS_RENTAS_MESSAGE}

CATEGORY_ALIASES: dict[str, str] = {
    alias: slug for slug, aliases in _CATEGORY_ALIAS_GROUPS.items() for alias in aliases
}

# Account aliases: common free-text words -> `finance_accounts.name`.
ACCOUNT_ALIASES: dict[str, str] = {
    "efectivo": "Efectivo",
    "cash": "Efectivo",
    "debito": "Tarjeta debito",
    "debit": "Tarjeta debito",
    "credito": "Tarjeta credito",
    "credit": "Tarjeta credito",
    "tarjeta": "Tarjeta credito",
    "ahorro": "Ahorro",
    "savings": "Ahorro",
}


@dataclass(frozen=True)
class FinanceBotConfig:
    # No currency setting: a transaction's currency is its account's currency
    # (decision D1). A configured default currency is what used to book pesos
    # as USD.
    default_account_name: str

    @classmethod
    def from_env(cls) -> FinanceBotConfig:
        return cls(
            default_account_name=(os.getenv("FINANCE_DEFAULT_ACCOUNT_NAME") or DEFAULT_FINANCE_ACCOUNT_NAME).strip(),
        )


class MessageRejected(ValueError):
    """A message refused for a SPECIFIC reason worth telling the user (as
    opposed to the generic "did not understand" ``None`` from the parser).
    ``reply`` is plain text, not yet HTML-escaped."""

    def __init__(self, reply: str) -> None:
        super().__init__(reply)
        self.reply = reply


@dataclass(frozen=True)
class ParsedMessage:
    """One successfully parsed ledger entry -- pure data, no I/O."""

    amount_cents: int
    category_id: str
    category_slug: str
    category_name: str
    kind: str
    account_id: str
    account_name: str
    currency: str
    notes: str


def _strip_accents(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text)
    return "".join(char for char in normalized if not unicodedata.combining(char))


def parse_amount_cents(token: str) -> int | None:
    """Parse a token as a positive amount in integer cents (no floats).

    Accepts an optional leading ``$``, digits with an optional ``.`` or ``,``
    decimal separator (at most 2 decimal digits -- money only has cents
    precision) and comma-grouped thousands (``1,200.50``). Returns ``None``
    (parse failure) for anything else, including zero/negative values -- there
    is no unary minus in this grammar. Raises ``MessageRejected`` when the
    amount is valid but above ``MAX_AMOUNT_CENTS``.
    """
    body = token[1:] if token.startswith("$") else token
    match = _PLAIN_AMOUNT_PATTERN.match(body) or _GROUPED_AMOUNT_PATTERN.match(body)
    if match is None:
        return None
    whole = match.group(1).replace(",", "").lstrip("0") or "0"
    if len(whole) > 12:  # already far above the cap; skip the big-int work
        raise MessageRejected(AMOUNT_TOO_LARGE_MESSAGE)
    cents = int(whole) * 100 + int((match.group(2) or "").ljust(2, "0"))
    if cents <= 0:
        return None
    if cents > MAX_AMOUNT_CENTS:
        raise MessageRejected(AMOUNT_TOO_LARGE_MESSAGE)
    return cents


def derive_client_id(update_id: int) -> uuid.UUID:
    """Deterministic idempotency key -- see `ops/finance_bot.py` docstring."""
    return uuid.uuid5(FINANCE_TELEGRAM_NAMESPACE, str(update_id))


def _match_category(token: str, categories: list[dict[str, Any]]) -> dict[str, Any] | None:
    lowered = token.lower()
    normalized = _strip_accents(token).lower()
    ambiguous_reply = _AMBIGUOUS_CATEGORY_WORDS.get(normalized)
    if ambiguous_reply is not None:
        raise MessageRejected(ambiguous_reply)

    for category in categories:
        if category["slug"].lower() == lowered:
            return category

    slug = CATEGORY_ALIASES.get(normalized)
    if slug is None:
        return None
    for category in categories:
        if category["slug"].lower() == slug:
            return category
    return None


def _match_account(
    tokens: list[str], accounts: list[dict[str, Any]]
) -> tuple[dict[str, Any] | None, list[str]]:
    """Return the first token that resolves to a known account (and the
    remaining tokens with it removed), or ``(None, tokens)`` unchanged."""
    for index, token in enumerate(tokens):
        normalized = _strip_accents(token).lower()
        canonical_name = ACCOUNT_ALIASES.get(normalized)
        if canonical_name is None:
            continue
        for account in accounts:
            if account["name"].lower() == canonical_name.lower():
                remaining = tokens[:index] + tokens[index + 1 :]
                return account, remaining
    return None, tokens


def _resolve_default_account(
    default_account_name: str, accounts: list[dict[str, Any]]
) -> dict[str, Any] | None:
    for account in accounts:
        if account["name"].lower() == default_account_name.lower():
            return account
    return None


def parse_message(
    text: str,
    *,
    categories: list[dict[str, Any]],
    accounts: list[dict[str, Any]],
    default_account_name: str,
) -> ParsedMessage | None:
    """Parse one free-text ledger message. Returns ``None`` on any parse
    failure -- amount, category, and account resolution are all
    all-or-nothing; there is no partial/fuzzy result. Raises
    ``MessageRejected`` for the failures that have a specific reply (amount
    too large, ambiguous keyword, stated currency that is not the account's).

    The currency is the resolved account's currency, never a bot setting. It
    may be a non-base currency; ``process_updates`` rejects those (the
    grammar has no way to carry an FX rate)."""
    tokens = text.split()
    if len(tokens) < 2:
        return None

    amount_cents = parse_amount_cents(tokens[0])
    if amount_cents is None:
        return None

    rest = tokens[1:]
    stated_currency = _CURRENCY_WORDS.get(rest[0].lower())
    if stated_currency is not None:
        rest = rest[1:]
        if not rest:
            return None

    category = _match_category(rest[0], categories)
    if category is None:
        return None

    remaining = rest[1:]
    account, remaining = _match_account(remaining, accounts)
    if account is None:
        account = _resolve_default_account(default_account_name, accounts)
    if account is None:
        return None

    currency = normalize_currency(account["currency"])
    if stated_currency is not None and stated_currency != currency:
        raise MessageRejected(
            CURRENCY_MISMATCH_MESSAGE.format(stated=stated_currency, account=account["name"], currency=currency)
        )

    notes = " ".join(remaining)

    return ParsedMessage(
        amount_cents=amount_cents,
        category_id=category["id"],
        category_slug=category["slug"],
        category_name=category["name"],
        kind=category["kind"],
        account_id=account["id"],
        account_name=account["name"],
        currency=currency,
        notes=notes,
    )


def build_transaction_row(
    parsed: ParsedMessage, *, update_id: int, occurred_at: datetime, raw_text: str
) -> dict[str, Any]:
    """Build the ledger row dict ready for ``upsert_finance_transactions``.

    Only base-currency messages reach this point (``process_updates`` rejects
    the rest), so the rate is 1 and the base amount is the amount itself.
    Written explicitly because the bot inserts straight through the
    repository, not through the API router that normally materializes them.
    """
    fx_rate_to_base, amount_base_cents = resolve_fx_and_base(parsed.amount_cents, parsed.currency, None)
    return {
        "client_id": str(derive_client_id(update_id)),
        "account_id": parsed.account_id,
        "category_id": parsed.category_id,
        "kind": parsed.kind,
        "amount_cents": parsed.amount_cents,
        "currency": parsed.currency,
        "fx_rate_to_base": fx_rate_to_base,
        "amount_base_cents": amount_base_cents,
        "occurred_at": occurred_at.isoformat(),
        "merchant": None,
        "notes": parsed.notes,
        "source": "telegram",
        "raw_input": raw_text,
    }
