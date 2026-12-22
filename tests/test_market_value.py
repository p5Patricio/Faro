from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from brain.investments.ledger import compute_ledger
from brain.investments.market_value import ticker_candidates, value_positions

BOUGHT = date(2026, 7, 8)
SPLIT_DAY = date(2026, 11, 5)
TODAY = date(2026, 12, 21)
FX = [(BOUGHT, Decimal("17.5")), (TODAY, Decimal("20"))]


def op(kind: str, symbol: str = "ACME *", day: date = BOUGHT, **fields) -> dict:
    return {
        "client_id": f"{kind}-{symbol}-{day}", "account_id": "acc", "trade_date": day, "kind": kind,
        "symbol": symbol, "instrument_type": "etf", "currency": "MXN", "fx_rate_to_mxn": Decimal(1), **fields,
    }


def value(operations: list[dict], closes: dict, fx=FX, today: date = TODAY) -> dict:
    return value_positions(compute_ledger(operations).positions, operations, closes, fx, today=today)


@pytest.mark.parametrize(
    ("symbol", "instrument", "expected"),
    [
        ("ACME *", "etf", ("ACME", "ACME.MX")),
        ("BRK B", "accion_sic", ("BRK-B",)),
        ("FIBRAX 13", "fibra", ("FIBRAX13.MX",)),
        ("TIENDA B", "accion_mx", ("TIENDAB.MX",)),
        ("BTC", "cripto", ("BTC-USD",)),
        ("FONDOX BO", "fondo", ()),
    ],
)
def test_ledger_symbols_map_to_price_tickers(symbol: str, instrument: str, expected: tuple[str, ...]) -> None:
    assert ticker_candidates(symbol, instrument) == expected


def test_value_and_gain_use_todays_fx_and_leave_unpriced_positions_out_of_the_total() -> None:
    operations = [
        op("buy", quantity=Decimal(2), amount_cents=350_000, fee_cents=1_000),
        op("buy", "FONDOX BO", instrument_type="fondo", quantity=Decimal(100), amount_cents=10_000),
    ]
    result = value(operations, {"ACME": [(BOUGHT, Decimal(100)), (TODAY, Decimal(110))]})

    acme, fund = result["positions"]
    # 2 x 110 USD x 20 = 4,400.00 MXN against a cost of 3,510.00.
    assert acme["market"] == {
        "status": "valued", "ticker": "ACME", "price_date": "2026-12-21", "value_mxn_cents": 440_000,
        "gain_mxn_cents": 89_000, "gain_pct": 25.36, "suggested_split_factor": None,
    }
    assert fund["market"]["status"] == "no_price"
    assert fund["market"]["value_mxn_cents"] is None
    assert result["valuation"] == {
        "value_mxn_cents": 440_000, "cost_mxn_cents": 351_000, "gain_mxn_cents": 89_000, "gain_pct": 25.36,
        "as_of": "2026-12-21", "valued_count": 1, "total_count": 2,
    }


def test_an_unrecorded_split_is_reported_instead_of_shown_as_a_loss() -> None:
    closes = {"ACME": [(BOUGHT, Decimal(25)), (TODAY, Decimal("27.5"))]}  # history restated 4:1
    buy = op("buy", quantity=Decimal(3), amount_cents=525_000)

    pending = value([buy], closes)
    assert pending["positions"][0]["market"]["status"] == "split_pending"
    assert pending["positions"][0]["market"]["suggested_split_factor"] == "4"
    assert pending["positions"][0]["market"]["value_mxn_cents"] is None
    assert pending["valuation"]["valued_count"] == 0

    recorded = value([buy, op("split", day=SPLIT_DAY, quantity=Decimal(4))], closes)
    assert recorded["positions"][0]["market"]["status"] == "valued"
    assert recorded["positions"][0]["market"]["value_mxn_cents"] == 660_000


def test_a_price_unlike_the_one_paid_or_an_old_price_is_not_used() -> None:
    buy = op("buy", quantity=Decimal(1), amount_cents=175_000)
    unlike = value([buy], {"ACME": [(BOUGHT, Decimal(40)), (TODAY, Decimal(40))]})
    assert unlike["positions"][0]["market"]["status"] == "price_mismatch"

    old = value([buy], {"ACME": [(BOUGHT, Decimal(100))]})
    assert old["positions"][0]["market"]["status"] == "no_price"


def test_missing_or_old_exchange_rate_never_values_a_dollar_position() -> None:
    buy = op("buy", quantity=Decimal(1), amount_cents=175_000)
    closes = {"ACME": [(BOUGHT, Decimal(100)), (TODAY, Decimal(110))]}
    assert value([buy], closes, fx=[])["positions"][0]["market"]["status"] == "no_price"
    assert value([buy], closes, fx=FX[:1])["positions"][0]["market"]["status"] == "no_price"
