"""Repository for ``country_indicators`` (``db/migrations/0027_country_indicators.sql``)."""

from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal
from typing import Any

from collector.local_repository import LocalPostgresRepository


class CountryRepository(LocalPostgresRepository):
    def tables_exist(self) -> bool:
        return self.relation_exists("country_indicators")

    def stored_editions(self) -> set[tuple[str, str]]:
        with self._cursor() as cur:
            cur.execute("SELECT DISTINCT indicator, edition FROM country_indicators")
            return {(row["indicator"], row["edition"]) for row in cur.fetchall()}

    def insert_values(self, indicator: str, edition: str, rows: Sequence[tuple[str, int, Decimal]]) -> int:
        """One statement, so an edition is stored whole or not at all."""
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO country_indicators (country, indicator, year, edition, value) "
                "SELECT country, %s, year, %s, value "
                "FROM unnest(%s::text[], %s::int[], %s::numeric[]) AS t(country, year, value) "
                "ON CONFLICT DO NOTHING",
                (indicator, edition, [row[0] for row in rows], [row[1] for row in rows], [row[2] for row in rows]),
            )
            return cur.rowcount

    def values_of(self, year: int) -> list[dict[str, Any]]:
        """The newest edition of each figure of ``year``."""
        with self._cursor() as cur:
            cur.execute(
                "SELECT DISTINCT ON (country, indicator) country, indicator, edition, value::text AS value "
                "FROM country_indicators WHERE year = %s ORDER BY country, indicator, fetched_at DESC",
                (year,),
            )
            return cur.fetchall()
