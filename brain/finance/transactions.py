"""Money rules of a ledger transaction, shared by the API and the statement importer."""

from __future__ import annotations

from typing import Any

from brain.finance.currency import BASE_CURRENCY, normalize_currency, resolve_fx_and_base


class FinanceValidationError(ValueError):
    """Domain validation error (the API answers it as HTTP 422)."""

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


def fx_required_detail(currency: str) -> str:
    return (
        f"Una transacción en {currency} necesita un tipo de cambio a {BASE_CURRENCY} mayor que cero, "
        f"y su monto convertido no puede exceder el límite permitido."
    )


def apply_transaction_base_amounts(
    row: dict[str, Any], *, account: dict[str, Any] | None, existing: dict[str, Any] | None
) -> None:
    """Validate ``row``'s currency against its account and set the
    materialized ``fx_rate_to_base`` / ``amount_base_cents`` on ``row``.

    Rules (decision D1): the transaction's currency must be its account's;
    the base currency always gets rate 1; a foreign currency needs a
    positive rate. The base amount is computed here, never taken from the
    client.

    ``row`` only holds the fields the client sent (``exclude_unset``), and
    ``amount_cents`` / ``currency`` are always among them. So "the edit does
    not touch the money" is decided by comparing them with the stored row: a
    foreign-currency edit that leaves amount and currency unchanged and sends
    no rate (a notes edit, a soft-delete) leaves the stored rate and base
    amount untouched instead of failing or clobbering them. An amount-only
    edit reuses the stored rate; a new row must carry its own.
    """
    if account is None:
        raise FinanceValidationError("La cuenta indicada no existe.")
    currency = row["currency"]
    account_currency = normalize_currency(account["currency"])
    if currency != account_currency:
        raise FinanceValidationError(
            f"La moneda de la transacción ({currency}) debe ser la de la cuenta ({account_currency})."
        )

    fx_rate = row.get("fx_rate_to_base")
    if currency != BASE_CURRENCY and fx_rate is None and existing is not None:
        if normalize_currency(existing["currency"]) == currency:
            if existing["amount_cents"] == row["amount_cents"]:
                row.pop("fx_rate_to_base", None)
                return
            fx_rate = existing.get("fx_rate_to_base")

    try:
        stored_rate, base_cents = resolve_fx_and_base(row["amount_cents"], currency, fx_rate)
    except (ValueError, ArithmeticError):
        # decimal.InvalidOperation is an ArithmeticError, not a ValueError.
        raise FinanceValidationError(fx_required_detail(currency)) from None
    row["fx_rate_to_base"] = stored_rate
    row["amount_base_cents"] = base_cents
