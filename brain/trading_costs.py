"""What one order really costs at each broker, for a person living in Mexico.

Published retail rates of the lowest-volume tier, read on ``VERIFIED_ON`` from the
official pages in ``Broker.sources`` (details and gaps:
``docs/research/bots-de-trading-y-brokers-api.md``). Amounts are ``Decimal`` in the
currency the market trades in: USD for US listings and crypto pairs, MXN for BMV
listings. Spread and price slippage are not part of a broker's rate and are not here.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

VERIFIED_ON = "2026-12-22"
MARKETS = ("us", "mx", "crypto")

GBM_RATE = Decimal("0.0025") * Decimal("1.16")  # 0.25 % + 16 % IVA
SEC_SELL_FEE = Decimal("0.0000206")  # US regulatory fee, sales only
IBKR_US_PER_SHARE, IBKR_US_MIN, IBKR_US_CAP = Decimal("0.005"), Decimal(1), Decimal("0.01")
IBKR_MX_RATE, IBKR_MX_MIN = Decimal("0.001"), Decimal(60)
IBKR_FX_RATE, IBKR_FX_MIN = Decimal("0.00002"), Decimal(2)
ALPACA_FX_RATE, ALPACA_FX_CAP = Decimal("0.015"), Decimal(40)
BITSO_TAKER = Decimal("0.0078")


@dataclass(frozen=True)
class Broker:
    key: str
    label: str
    markets: tuple[str, ...]
    whole_shares: bool
    has_api: bool
    residents: str
    fees: str
    sources: tuple[str, ...]


BROKERS: dict[str, Broker] = {
    broker.key: broker
    for broker in (
        Broker(
            "gbm", "GBM", ("us", "mx"), True, False,
            "Casa de bolsa mexicana: entrega constancias para tu declaración.",
            "0.25% + IVA en cada compra o venta.",
            ("https://global.gbm.com/wp-content/uploads/2026/10/29143736/Guia-de-Servicios-GBM-V0926.pdf",),
        ),
        Broker(
            "ibkr", "Interactive Brokers", ("us", "mx"), False, True,
            "México está en su lista de países. Tú calculas y declaras el impuesto. "
            "Falta confirmar si puedes operar la BMV por API.",
            "EE. UU.: 0.005 USD por acción, mínimo 1 USD y máximo 1% de la orden. BMV: 0.10%, mínimo 60 MXN. "
            "Cambiar pesos a dólares: mínimo 2 USD.",
            (
                "https://www.interactivebrokers.com/en/pricing/commissions-stocks.php",
                "https://www.interactivebrokers.com/en/pricing/commissions-spot-currencies.php",
                "https://www.interactivebrokers.com/en/accounts/open-account-country-list.php",
            ),
        ),
        Broker(
            "alpaca", "Alpaca", ("us",), False, True,
            "No publica si acepta residentes en México para dinero real: hay que preguntarle. "
            "Tú calculas y declaras el impuesto.",
            "Sin comisión por orden. Depositar en moneda local: 1.5%, máximo 40 USD por transferencia.",
            ("https://files.alpaca.markets/disclosures/library/BrokFeeSched.pdf",),
        ),
        Broker(
            "bitso", "Bitso", ("crypto",), False, True,
            "Plataforma mexicana de criptomonedas. Tú calculas y declaras el impuesto.",
            "0.78% en cada orden inmediata contra pesos (primer nivel de volumen).",
            ("https://bitso.com/fees",),
        ),
    )
}


def market_for(ticker: str) -> str | None:
    """The market a stored ticker trades in, or None when no broker here covers it."""
    upper = ticker.upper()
    if upper.endswith(".MX"):
        return "mx"
    if upper.endswith("-USD"):
        return "crypto"
    if "." in upper or "=" in upper or upper.startswith("^"):
        return None
    return "us"


def order_cost(broker: str, market: str, side: str, notional: Decimal, price: Decimal) -> Decimal:
    """Commission and regulatory fees of one order, in the market's currency."""
    if market not in BROKERS[broker].markets:
        raise ValueError(f"{broker} does not trade {market}")
    if notional <= 0:
        return Decimal(0)
    if broker == "gbm":
        return notional * GBM_RATE
    if broker == "bitso":
        return notional * BITSO_TAKER
    if market == "mx":
        return max(IBKR_MX_MIN, notional * IBKR_MX_RATE)
    regulatory = notional * SEC_SELL_FEE if side == "sell" else Decimal(0)
    if broker == "alpaca":
        return regulatory
    # The 1 % cap wins over the 1 USD minimum, as the IBKR page states.
    return min(max(IBKR_US_MIN, notional / price * IBKR_US_PER_SHARE), notional * IBKR_US_CAP) + regulatory


def deposit_cost(broker: str, market: str, amount_usd: Decimal) -> Decimal:
    """USD cost of turning one deposit in pesos into buying power."""
    if market != "us" or amount_usd <= 0:
        return Decimal(0)
    if broker == "ibkr":
        return max(IBKR_FX_MIN, amount_usd * IBKR_FX_RATE)
    if broker == "alpaca":
        return min(ALPACA_FX_CAP, amount_usd * ALPACA_FX_RATE)
    return Decimal(0)


def yearly_buying_cost(broker: str, market: str, amount_mxn: Decimal, purchases: int, fx: Decimal) -> Decimal:
    """MXN paid in a year by someone who deposits and buys ``amount_mxn`` ``purchases`` times."""
    rate = Decimal(1) if market == "mx" else fx
    amount = amount_mxn / rate
    # Share price only matters above 200 shares per order; 100 is a neutral reference.
    each = order_cost(broker, market, "buy", amount, Decimal(100)) + deposit_cost(broker, market, amount)
    return each * rate * purchases
