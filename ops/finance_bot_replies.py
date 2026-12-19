"""Pure reply text builders for the personal-finance Telegram bot.

Stdlib only -- no database, network, or ``requests`` imports so parsing and
reply formatting can be imported and tested completely offline.
"""

from __future__ import annotations

from html import escape as _html_escape
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ops.finance_bot_parsing import ParsedMessage

REJECTION_MESSAGE = "No entendi ese mensaje. Formato: <monto> <categoria> [cuenta] [notas]"

# The message grammar has no way to state an FX rate, so the bot can only
# book into accounts whose currency is the ledger's base currency.
NON_BASE_ACCOUNT_MESSAGE = (
    "La cuenta {account} está en {currency}, una moneda distinta de la base del registro ({base}). "
    "Para registrar movimientos desde Telegram, la moneda de la cuenta debe ser {base}. "
    "Puedes capturar este movimiento en la app con su tipo de cambio."
)

AMOUNT_TOO_LARGE_MESSAGE = (
    "El monto es demasiado grande: el máximo por mensaje es $1,000,000,000.00. "
    "Revísalo y vuelve a enviarlo."
)

AMBIGUOUS_RENTAS_MESSAGE = (
    "«rentas» se parece demasiado a «renta» y cambiaría un gasto por un ingreso. "
    "Escribe «renta» para pagar la renta (gasto de vivienda) o «ingreso-renta» "
    "para registrar rentas que recibes."
)

CURRENCY_MISMATCH_MESSAGE = (
    "Indicaste {stated}, pero la cuenta {account} está en {currency}. "
    "Usa una cuenta en {stated} o quita la moneda del mensaje."
)

WRITE_FAILED_MESSAGE = (
    "No pude guardar {kind} de {amount} {currency} en {category}. "
    "Vuelve a enviar el mensaje en unos minutos."
)

_KIND_LABELS: dict[str, str] = {"expense": "gasto", "income": "ingreso"}


def escape_html_text(text: str) -> str:
    """Escape only ``&``, ``<``, ``>`` (Telegram ``parse_mode=HTML`` escape set)
    without importing ``ops.telegram_notifier`` (and transitively ``requests``)."""
    return _html_escape(text, quote=False)


def format_cents(cents: int) -> str:
    """``150050`` -> ``$1,500.50`` (integer arithmetic, no float rounding)."""
    return f"${cents // 100:,}.{cents % 100:02d}"


def format_rejection_reply(reply: str) -> str:
    """HTML-escape a plain-text rejection reply."""
    return escape_html_text(reply)


def format_non_base_account_reply(*, account_name: str, currency: str, base_currency: str) -> str:
    """Build the HTML reply explaining why a non-base currency account was refused."""
    return NON_BASE_ACCOUNT_MESSAGE.format(
        account=escape_html_text(account_name),
        currency=escape_html_text(currency),
        base=base_currency,
    )


def format_reply_texts(parsed: ParsedMessage) -> tuple[str, str]:
    """``(confirmation, failure)`` HTML replies for one accepted message. Both
    name the kind, the currency and the category that was chosen, so a wrong
    guess is visible right away."""
    kind = _KIND_LABELS.get(parsed.kind, parsed.kind)
    amount = format_cents(parsed.amount_cents)
    currency = escape_html_text(parsed.currency)
    category = escape_html_text(parsed.category_name)
    confirmation = (
        f"OK: {kind} de {amount} {currency} en la categoría {category} "
        f"(cuenta {escape_html_text(parsed.account_name)})."
    )
    failure = WRITE_FAILED_MESSAGE.format(kind=kind, amount=amount, currency=currency, category=category)
    return confirmation, failure
