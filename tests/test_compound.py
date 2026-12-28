from __future__ import annotations

from decimal import Decimal

from fastapi.testclient import TestClient

from api.main import app
from brain.finance.compound import grow


def _grow(**over) -> dict:
    return grow(**{
        "initial_cents": 100_000, "monthly_cents": 0, "years": 10, "return_pct": Decimal(0), "fee_pct": Decimal(0),
        "inflation_pct": Decimal(0), **over,
    })


def test_yearly_rate_compounds_to_exactly_that_rate() -> None:
    assert _grow(years=2, return_pct=Decimal(10))["value_cents"] == 121_000


def test_without_return_the_money_is_what_was_put_in() -> None:
    result = _grow(monthly_cents=1_000, years=2)
    assert result["contributed_cents"] == result["value_cents"] == result["real_value_cents"] == 124_000
    assert result["fee_cost_cents"] == 0
    assert [row["year"] for row in result["timeline"]] == [0, 1, 2]


def test_contributions_arrive_at_the_end_of_each_month() -> None:
    result = _grow(initial_cents=0, monthly_cents=1_000, years=1, return_pct=Decimal(12))
    # An annuity: 1000 * 0.12 / (1.12 ** (1 / 12) - 1).
    assert result["value_cents"] == 12_646


def test_fee_is_charged_on_the_balance_every_year() -> None:
    cheap, costly = _grow(fee_pct=Decimal("0.25")), _grow(fee_pct=Decimal("2.5"))
    assert (cheap["fee_cost_cents"], costly["fee_cost_cents"]) == (2_472, 22_367)


def test_inflation_above_the_return_loses_purchasing_power() -> None:
    result = _grow(monthly_cents=1_000, return_pct=Decimal(3), inflation_pct=Decimal(6))
    assert result["value_cents"] > result["contributed_cents"]
    assert result["real_value_cents"] < result["real_contributed_cents"] < result["contributed_cents"]


def test_endpoint_compares_two_fees_and_rejects_impossible_input() -> None:
    client = TestClient(app)
    body = {"initial_cents": 100_000, "monthly_cents": 0, "years": 10, "return_pct": "0", "fee_pct": "0.25",
            "inflation_pct": "0", "compare_fee_pct": "2.5"}
    answer = client.post("/api/finance/compound", json=body)
    assert answer.status_code == 200
    data = answer.json()
    assert (data["result"]["value_cents"], data["compared"]["value_cents"]) == (97_528, 77_633)
    assert client.post("/api/finance/compound", json={**body, "compare_fee_pct": None}).json()["compared"] is None
    for bad in ({"years": 0}, {"fee_pct": "11"}, {"initial_cents": 0}, {"return_pct": "NaN"}):
        assert client.post("/api/finance/compound", json={**body, **bad}).status_code == 422
