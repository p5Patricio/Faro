"""Risk-profiles repository mixin.

Owns scope-based risk profiles (``default``, ``asset_class``, ``ticker``).
"""

from __future__ import annotations

from typing import Any

from psycopg import sql

from collector.repositories.base import _RepositoryBase


class RiskProfilesMixin(_RepositoryBase):
    def get_default_risk_profile(self) -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute(
                "SELECT * FROM risk_profiles WHERE scope_type = %s ORDER BY updated_at DESC LIMIT 1",
                ("default",),
            )
            return cur.fetchone()

    def get_scoped_risk_profile(self, scope_type: str, scope_value: str = "") -> dict[str, Any] | None:
        with self._cursor() as cur:
            cur.execute(
                "SELECT * FROM risk_profiles WHERE scope_type = %s AND scope_value = %s "
                "ORDER BY updated_at DESC LIMIT 1",
                (scope_type, scope_value),
            )
            return cur.fetchone()

    def get_risk_profile_for_asset(
        self,
        ticker: str | None = None,
        asset_class: str | None = None,
    ) -> dict[str, Any] | None:
        if ticker:
            profile = self.get_scoped_risk_profile("ticker", ticker.upper())
            if profile:
                return profile
        if asset_class:
            profile = self.get_scoped_risk_profile("asset_class", asset_class.lower())
            if profile:
                return profile
        return self.get_default_risk_profile()

    def upsert_default_risk_profile(self, profile: dict[str, Any]) -> dict[str, Any]:
        return self.upsert_risk_profile(profile, scope_type="default", scope_value="")

    def upsert_risk_profile(
        self,
        profile: dict[str, Any],
        scope_type: str = "default",
        scope_value: str = "",
    ) -> dict[str, Any]:
        payload = {
            **profile,
            "name": profile.get("name") or "default",
            "scope_type": scope_type,
            "scope_value": scope_value,
        }
        columns = list(payload.keys())
        conflict_cols = ("scope_type", "scope_value")
        update_cols = [column for column in columns if column not in conflict_cols]

        insert_cols_sql = sql.SQL(", ").join(sql.Identifier(column) for column in columns)
        placeholders_sql = sql.SQL(", ").join(sql.Placeholder() for _ in columns)
        updates: list[sql.Composable] = [
            sql.SQL("{column} = EXCLUDED.{column}").format(column=sql.Identifier(column))
            for column in update_cols
        ]
        updates.append(sql.SQL("updated_at = now()"))
        query = sql.SQL(
            "INSERT INTO risk_profiles ({cols}) VALUES ({placeholders}) "
            "ON CONFLICT (scope_type, scope_value) DO UPDATE SET {updates} "
            "RETURNING *"
        ).format(
            cols=insert_cols_sql,
            placeholders=placeholders_sql,
            updates=sql.SQL(", ").join(updates),
        )
        params = tuple(payload[column] for column in columns)
        with self._cursor() as cur:
            cur.execute(query, params)
            return self._require_row(cur, "UPSERT risk_profiles")
