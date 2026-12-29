"""Countries and figures of the country table: only countries whose stock market the ETF guide covers."""

from __future__ import annotations

from typing import NamedTuple


class Country(NamedTuple):
    code: str  # ISO 3166-1 alpha-3, as the IMF uses it
    name: str
    etfs: tuple[str, ...]


# Alphabetical on purpose: the page has no ranking.
COUNTRIES: tuple[Country, ...] = (
    Country("DEU", "Alemania", ("EWG",)),
    Country("AUS", "Australia", ("EWA",)),
    Country("BRA", "Brasil", ("EWZ",)),
    Country("CAN", "Canadá", ("EWC",)),
    Country("CHL", "Chile", ("ECH",)),
    Country("CHN", "China", ("MCHI",)),
    Country("COL", "Colombia", ("COLO",)),
    Country("ESP", "España", ("EWP",)),
    Country("USA", "Estados Unidos", ("VTI", "ITOT")),
    Country("FRA", "Francia", ("EWQ",)),
    Country("IND", "India", ("INDA",)),
    Country("JPN", "Japón", ("EWJ",)),
    Country("MEX", "México", ("EWW", "NAFTRACISHRS.MX")),
    Country("PER", "Perú", ("EPU",)),
    Country("GBR", "Reino Unido", ("EWU",)),
    Country("ZAF", "Sudáfrica", ("EZA",)),
)

INDICATORS: dict[str, str] = {
    "NGDPD": "gdp_usd_bn",
    "NGDPDPC": "gdp_per_person_usd",
    "NGDP_RPCH": "growth_pct",
    "PCPIPCH": "inflation_pct",
    "GGXWDG_NGDP": "debt_pct_gdp",
    "LUR": "unemployment_pct",
    "LP": "population_m",
}
