"""Invented figures; no test reaches the IMF."""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal

import psycopg
from fastapi.testclient import TestClient

from api.main import app, get_repository
from brain.etf_guide import load_guide
from collector.country_catalog import COUNTRIES
from collector.country_repository import CountryRepository
from collector.local_repository import LocalPostgresRepository
from collector.providers.imf_provider import yearly_values
from collector.run_country_job import run_country_job

YEAR = datetime.now(tz=UTC).year - 1
TODAY = date(YEAR + 1, 6, 1)


class Imf:
    def __init__(self, edition: str = "WEO (April)", growth: float = 0.5) -> None:
        self.edition, self.growth, self.asked = edition, growth, []

    def __call__(self, path: str) -> dict:
        self.asked.append(path)
        if path == "indicators":
            return {"indicators": {code: {"source": self.edition} for code in ("NGDP_RPCH", "LUR", "LP")}}
        if path == "LP":
            raise OSError("down")
        values = {"NGDP_RPCH": {"MEX": {str(YEAR): self.growth, str(YEAR + 5): 9}, "XXX": {str(YEAR): 1}},
                  "LUR": {"MEX": {str(YEAR): 2.6}}}
        return {"values": {path: values[path]}}


def test_only_the_countries_and_years_asked_and_nothing_made_up() -> None:
    raw = {"values": {"LUR": {"MEX": {"2024": 0, "2025": None, "2031": 3}, "XXX": {"2024": 1}}}}
    assert yearly_values("LUR", ["MEX", "PER"], 2020, 2026, lambda _: raw) == [("MEX", 2024, Decimal(0))]


def test_every_country_has_a_fund_of_the_etf_guide() -> None:
    known = {fund["ticker"] for fund in load_guide()["funds"]}
    assert all(country.etfs and set(country.etfs) <= known for country in COUNTRIES)
    assert [country.name for country in COUNTRIES] == sorted(country.name for country in COUNTRIES)


def test_runtime_scenario_from_the_job_to_the_table_with_missing_figures_as_missing(
    db_connection: psycopg.Connection, repository: LocalPostgresRepository
) -> None:
    db_connection.execute("DELETE FROM country_indicators")
    countries = CountryRepository(connection=db_connection)
    first = run_country_job(countries, today=TODAY, fetch=Imf())
    assert first["stored"] == 2 and "LP" in [error["item"] for error in first["errors"]]
    again = Imf()
    run_country_job(countries, today=TODAY, fetch=again)
    assert again.asked == ["indicators", "LP"]  # a stored edition is not downloaded again

    app.dependency_overrides[get_repository] = lambda: repository
    try:
        client = TestClient(app)
        rows = {row["code"]: row for row in client.get("/api/macro/countries").json()["countries"]}
        assert (rows["MEX"]["growth_pct"], rows["MEX"]["unemployment_pct"]) == (0.5, 2.6)
        assert rows["MEX"]["population_m"] is None and rows["PER"]["growth_pct"] is None

        db_connection.execute("UPDATE country_indicators SET fetched_at = fetched_at - interval '1 day'")
        run_country_job(countries, today=TODAY, fetch=Imf("WEO (October)", growth=0.7))
        body = client.get("/api/macro/countries").json()
        assert next(row for row in body["countries"] if row["code"] == "MEX")["growth_pct"] == 0.7
        assert body["editions"] == ["WEO (October)"]
    finally:
        app.dependency_overrides.clear()


def test_without_the_migration_the_job_is_skipped() -> None:
    class Missing:
        def tables_exist(self) -> bool:
            return False

    assert run_country_job(Missing(), fetch=Imf())["status"] == "skipped"  # type: ignore[arg-type]
