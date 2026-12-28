"""Synthetic figures, in millions, for invented companies."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.routers import company
from brain.company_card import (
    describe,
    eps_growth,
    last_twelve_months,
    payback_years,
    peer_medians,
    quality_and_price,
    repair_annual,
    traits,
)

TODAY = date(2026, 12, 28)
SHARES = "WeightedAverageNumberOfDilutedSharesOutstanding"


def row(end: str, value: float, period: str = "FY", filed: str = "2026-02-15") -> dict:
    return {"period_end": date.fromisoformat(end), "fiscal_period": period,
            "filed_date": date.fromisoformat(filed), "value": Decimal(str(value))}


def quarters(year: int, *values: float) -> list[dict]:
    ends = (("Q1", "03-31", "04-30"), ("Q2", "06-30", "07-30"), ("Q3", "09-30", "10-30"))
    return [row(f"{year}-{end}", value, name, f"{year}-{filed}")
            for (name, end, filed), value in zip(ends, values, strict=False)]


ANNUAL = [row("2025-12-31", 100), row("2024-12-31", 80), row("2023-12-31", 64)]
INCOME = [*ANNUAL, *quarters(2025, 20, 25, 25), *quarters(2026, 30, 30, 35)]


def test_last_twelve_months_swap_last_years_quarters_for_the_new_ones() -> None:
    result = last_twelve_months(INCOME, TODAY)
    assert result == {"value": Decimal(125), "period_end": date(2026, 9, 30), "basis": "últimos 12 meses"}


def test_a_missing_quarter_stops_the_sum_instead_of_leaving_a_hole() -> None:
    without_q2 = [item for item in INCOME if item["period_end"] != date(2026, 6, 30)]
    assert last_twelve_months(without_q2, TODAY)["period_end"] == date(2026, 3, 31)


def test_an_annual_report_that_lists_quarters_is_added_up() -> None:
    report = [row("2025-12-31", 30), *(row(f"2025-{end}", value) for end, value in
              (("09-30", 25), ("06-30", 25), ("03-31", 20))), row("2024-12-31", 80)]
    assert last_twelve_months(report, TODAY)["value"] == 100
    assert eps_growth(report, []) is None


def test_a_fourth_quarter_labelled_as_the_year_is_repaired_only_with_proof() -> None:
    wrong = [row("2025-12-31", 30), *ANNUAL[1:], *quarters(2025, 20, 25, 25)]
    assert repair_annual(wrong, [row("2025-12-31", 101)])[0]["value"] == 100
    assert repair_annual(wrong, []) is wrong
    facts = {"NetIncomeLoss": wrong, "ProfitLoss": [row("2025-12-31", 101)]}
    assert describe(facts, None, None, TODAY, piotroski=7)["piotroski"] is None
    assert repair_annual(INCOME, [row("2025-12-31", 101)]) is INCOME


def test_old_results_are_no_data() -> None:
    assert last_twelve_months([row("2024-12-31", 80, filed="2025-02-15")], TODAY) is None


def test_a_split_does_not_change_the_pe_nor_the_growth() -> None:
    """4:1 split after the last report: price / 4 and shares x 4 leave the market value alone,
    and the shares of old filings (never restated) are not used."""
    old = [row("2024-12-31", 10, filed="2025-02-15"), row("2023-12-31", 10, filed="2025-02-15")]
    restated = [row("2025-12-31", 40), row("2024-12-31", 40), row("2023-12-31", 40)]
    price, shares = Decimal(250), Decimal(10)
    before = describe({"NetIncomeLoss": INCOME, SHARES: [row(str(r["period_end"]), 10) for r in ANNUAL]},
                      price * shares, None, TODAY)
    after = describe({"NetIncomeLoss": INCOME, SHARES: [*old, *restated]}, price / 4 * shares * 4, None, TODAY)
    assert before["pe"] == after["pe"] == 20.0
    assert before["growth"] == after["growth"]
    assert after["growth"]["pct"] == 25.0 and after["growth"]["years"] == 2


def test_losses_have_no_pe_no_payback_and_no_growth() -> None:
    losing = [row("2025-12-31", -50), row("2024-12-31", 80)]
    result = describe({"NetIncomeLoss": losing, SHARES: [row("2025-12-31", 10), row("2024-12-31", 10)]},
                      Decimal(1000), None, TODAY)
    assert result["loss"] and result["pe"] is result["payback_years"] is result["growth"] is None


@pytest.mark.parametrize(("pe", "growth", "years"), [
    (20.0, None, 20.0), (20.0, 10.0, 10.9), (20.0, 80.0, 9.2), (20.0, 15.0, 9.2), (20.0, -5.0, None),
    (None, 10.0, None),
])
def test_payback_counts_years_of_earnings_with_growth_capped(pe, growth, years) -> None:
    assert payback_years(pe, growth) == years


def test_a_bank_has_no_debt_ratio_nor_piotroski_and_a_company_without_data_has_nothing() -> None:
    facts = {"NetIncomeLoss": INCOME, "StockholdersEquity": [row("2026-09-30", 500, "Q3", "2026-10-30")],
             "LongTermDebt": [row("2026-09-30", 900, "Q3", "2026-10-30")]}
    bank = describe(facts, Decimal(1000), "Financials", TODAY, piotroski=7)
    assert bank["roe"] == 25.0 and bank["debt_to_equity"] is bank["piotroski"] is None
    assert describe(facts, Decimal(1000), "Energy", TODAY, piotroski=7)["debt_to_equity"] == 1.8
    empty = describe({}, None, None, TODAY)
    assert empty["income"] is None and not empty["loss"]


def test_the_side_of_its_peers_comes_with_its_comparisons() -> None:
    def company(pe, roe, debt=1.0, sector="Tech"):
        return {"sector": sector, "pe": pe, "roe": roe, "debt_to_equity": debt, "piotroski": None,
                "growth": {"pct": 12.0}, "dividend_yield": 1.0}

    peers = {"AAA": company(12, 30, 0.2), **{f"T{i}": company(20 + i, 10 + i) for i in range(5)},
             "ZZZ": company(500, 1, sector="Energy")}
    medians = peer_medians("AAA", peers)
    assert medians == {"scope": "Tech", "count": 5, "pe": 22, "roe": 12, "debt_to_equity": 1.0}
    result = quality_and_price(peers["AAA"], medians)
    assert result["solid"] and result["cheap"]
    assert [check["key"] for check in result["checks"]] == ["roe", "debt_to_equity"]
    assert quality_and_price({**peers["AAA"], "roe": 1}, medians)["solid"] is None  # one good, one bad
    assert traits(peers["AAA"], medians) == ["crecimiento", "valor"]
    assert peer_medians("ZZZ", peers)["scope"] is None
    alone = quality_and_price({**peers["AAA"], "debt_to_equity": None, "pe": None}, medians)
    assert alone["solid"] is alone["cheap"] is None


class FakeRepository:
    def facts_since(self, tickers, concepts, since):
        return {"AAPL": {"NetIncomeLoss": INCOME}}

    def market_caps_since(self, tickers, since):
        return {"AAPL": (TODAY, Decimal(2500))}

    def latest_closes(self, tickers):
        return {"AAPL": (TODAY, Decimal("50"))}

    def trailing_dividends(self, tickers, since):
        return {"AAPL": Decimal("2")}

    def get_asset_id(self, ticker):
        return "id"

    def get_fundamental_facts(self, asset_id):
        return pd.DataFrame()


def test_runtime_scenario_the_card_is_served_and_says_when_it_has_no_data(monkeypatch) -> None:
    class Today(date):
        @classmethod
        def today(cls):
            return TODAY

    monkeypatch.setattr(company, "date", Today)
    app.dependency_overrides[company.get_company_repository] = FakeRepository
    try:
        client = TestClient(app)
        card = client.get("/api/company/aapl").json()
        assert (card["pe"], card["eps"], card["dividend_yield"], card["traits"]) == (20.0, 2.5, 4.0, ["dividendos"])
        assert card["position"] == {"checks": [], "solid": None, "cheap": None}
        assert "SEC" in client.get("/api/company/MSFT").json()["reason"]
        assert client.get("/api/company/BTC-USD").json()["available"] is False
    finally:
        app.dependency_overrides.pop(company.get_company_repository)
