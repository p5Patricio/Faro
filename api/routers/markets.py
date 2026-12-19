"""Markets overview API (mounted at ``/api`` by ``api/main.py``, route
``/markets/overview``): indices, FX, commodities and yields tracked daily from
``config/universe.markets.json``.

No fallback data: when the database is unavailable or raises ``RuntimeError``,
returns 503 via ``api.errors.database_unavailable``.
"""

from __future__ import annotations

import logging
from datetime import UTC, date, datetime
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, Depends

from api.errors import database_unavailable
from api.main import get_repository
from collector.local_repository import LocalPostgresRepository
from collector.universe import MARKET_ASSET_CLASSES, load_universe_document

router = APIRouter()

logger = logging.getLogger("faro.api")

MARKETS_UNIVERSE_FILE = Path(__file__).resolve().parents[2] / "config" / "universe.markets.json"

# (key, label) in display order; each member of the universe file names its group key.
GROUPS: tuple[tuple[str, str], ...] = (
    ("indices_us", "EE.UU."),
    ("indices_mx", "México"),
    ("indices_ca", "Canadá"),
    ("indices_cn", "China y Hong Kong"),
    ("fx", "Divisas"),
    ("commodities", "Materias primas"),
    ("yields", "Rendimientos"),
)

STALE_AFTER_DAYS = 4

def _log_repo_error(error: Exception) -> None:
    logger.warning(
        "endpoint=get_markets_overview repository error: %s: %s",
        type(error).__name__,
        error,
        exc_info=error,
    )


def _item(member: dict, *, last: float, change_pct: float | None, as_of: str, stale: bool) -> dict:
    return {
        "ticker": member["ticker"],
        "name": member.get("name") or member["ticker"],
        "last": round(last, 4),
        "change_pct": round(change_pct, 4) if change_pct is not None else None,
        "as_of": as_of,
        "stale": stale,
        "currency": member.get("currency"),
        "unit": member.get("unit") or "price",
    }


def _assemble(members: tuple[dict, ...], items_by_ticker: dict[str, dict]) -> dict:
    groups = []
    for key, label in GROUPS:
        items = [
            items_by_ticker[member["ticker"].upper()]
            for member in members
            if member.get("group") == key and member["ticker"].upper() in items_by_ticker
        ]
        if items:
            groups.append({"key": key, "label": label, "items": items})
    return {"as_of": datetime.now(tz=UTC).isoformat(), "groups": groups}


def _bar_date(value) -> date:
    # The repository session is pinned to a non-UTC timezone; read the bar's date in UTC.
    timestamp = pd.Timestamp(value)
    if timestamp.tzinfo is not None:
        timestamp = timestamp.tz_convert("UTC")
    return timestamp.date()


def _build_live_overview(repository: LocalPostgresRepository) -> dict:
    members = load_universe_document(MARKETS_UNIVERSE_FILE).members
    assets_by_ticker = {
        (asset.get("ticker") or "").upper(): asset
        for asset in repository.get_assets()
        if (asset.get("asset_class") or "").lower() in MARKET_ASSET_CLASSES
    }
    price_pairs = repository.get_latest_price_pairs([asset["id"] for asset in assets_by_ticker.values()])
    today = datetime.now(tz=UTC).date()

    items_by_ticker: dict[str, dict] = {}
    for member in members:
        ticker = member["ticker"].upper()
        asset = assets_by_ticker.get(ticker)
        if asset is None:
            continue
        # Sort defensively (newest first), as the heatmap does.
        rows = price_pairs[price_pairs["asset_id"] == asset["id"]].sort_values("timestamp", ascending=False)
        if rows.empty:
            continue
        closes = [float(value) for value in rows["close"].tolist()]
        change_pct: float | None = None
        if len(closes) > 1 and closes[1]:
            change_pct = ((closes[0] - closes[1]) / closes[1]) * 100
        bar_date = _bar_date(rows["timestamp"].iloc[0])
        items_by_ticker[ticker] = _item(
            member,
            last=closes[0],
            change_pct=change_pct,
            as_of=bar_date.isoformat(),
            stale=(today - bar_date).days > STALE_AFTER_DAYS,
        )
    return _assemble(members, items_by_ticker)


@router.get("/markets/overview")
def get_markets_overview(
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """Latest close and daily change for the tracked indices, FX pairs,
    commodities and yields, grouped for display. Instruments with no stored
    prices are skipped; groups left empty are omitted."""
    if repository is None:
        raise database_unavailable()

    try:
        return _build_live_overview(repository)
    except RuntimeError as error:
        _log_repo_error(error)
        raise database_unavailable() from error
