from __future__ import annotations

import copy
import json

import pytest
from fastapi.testclient import TestClient

from api.main import app
from brain.etf_guide import GUIDE_FILE, parse_guide
from collector.universe import load_universe_document

RAW = json.loads(GUIDE_FILE.read_text(encoding="utf-8"))


def test_every_etf_of_the_catalog_is_in_the_guide_and_the_other_way_round() -> None:
    catalog = load_universe_document(GUIDE_FILE.parent / "universe.etf_fibra.json")
    assert {fund["ticker"] for fund in RAW["funds"]} == {
        member["ticker"] for member in catalog.members if member["asset_class"] == "etf"}


@pytest.mark.parametrize("change", [
    {"expense_pct": "gratis"}, {"expense_pct": "30"}, {"source": ""}, {"category": "otra"}, {"holds": "aire"},
    {"ticker": RAW["funds"][1]["ticker"]},
])
def test_refuses_a_fund_without_a_sourced_fee_or_a_known_kind(change) -> None:
    raw = copy.deepcopy(RAW)
    raw["funds"][0].update(change)
    with pytest.raises(ValueError):
        parse_guide(raw)


def test_runtime_scenario_the_guide_needs_no_database_and_starts_with_the_cheapest() -> None:
    data = TestClient(app).get("/api/etf-guide").json()
    broad = [fund for fund in data["funds"] if fund["category"] == "eeuu"]
    assert [float(fund["expense_pct"]) for fund in broad] == sorted(float(fund["expense_pct"]) for fund in broad)
    assert {fund["ticker"] for fund in data["funds"] if fund["holds"] == "futuros"} == {"USO", "CORN", "CANE"}
    assert data["estate_tax"]["threshold_usd"] == 60_000 and data["estate_tax"]["source"].startswith("https://www.irs.gov/")
