"""Daily public-data market analysis written by the heavy Gemini models.

Models are tried in order: Helium, Hydrogen, 3.8 Flash (``ANALYSIS_ROLES``).

Privacy invariant (spec S2):
    Inputs come exclusively from PUBLIC tables (``predictions``, ``assets``,
    ``prices``, ``macro_observations``, and the public ``news_digest`` rows in
    ``llm_outputs``). This module NEVER queries personal tables
    (``finance_*``, ``investment_*``, ``cfdi_*``, ``retention_*``).
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo

import pandas as pd
from pydantic import BaseModel, Field

from brain.llm.client import BudgetExceeded, GeminiCallFailed, GeminiClient, GeminiNotConfigured
from brain.llm.digest import DIGEST_KIND
from brain.llm.repository import LlmRepository
from brain.signals import select_signals
from collector.dashboard_repository import DashboardRepository
from collector.local_repository import LocalPostgresRepository
from collector.macro_catalog import SECTIONS as MACRO_SECTIONS
from collector.macro_catalog import SERIES_BY_ID as MACRO_SERIES_BY_ID
from collector.macro_repository import MacroRepository
from collector.universe import MARKET_ASSET_CLASSES, load_universe_document

DAILY_ANALYSIS_KIND = "daily_analysis"
DAILY_ANALYSIS_PROMPT_VERSION = "analysis-v2"
DAILY_ANALYSIS_ROLE = "analysis"

MEXICO_TZ = ZoneInfo("America/Mexico_City")
MARKETS_UNIVERSE_FILE = Path(__file__).resolve().parents[2] / "config" / "universe.markets.json"
DEFAULT_SIGNALS_LIMIT = 5
DIGEST_LOOKBACK = timedelta(hours=26)
MAX_DIGESTS = 9  # one day of digests, one every two hours
_PCT_QUANT = Decimal("0.01")

_MARKET_GROUPS: tuple[tuple[str, str], ...] = (
    ("indices_us", "EE.UU."),
    ("indices_mx", "México"),
    ("indices_ca", "Canadá"),
    ("indices_cn", "China y Hong Kong"),
    ("fx", "Divisas"),
    ("commodities", "Materias primas"),
    ("yields", "Rendimientos"),
)


class PromisingPick(BaseModel):
    ticker: str
    thesis_es: str
    risks_es: str
    model_signal: str
    model_confidence: float | None = None


class DiscardPick(BaseModel):
    ticker: str
    reason_es: str
    model_signal: str
    model_confidence: float | None = None


class WatchItem(BaseModel):
    ticker: str
    why_es: str


class SectorView(BaseModel):
    sector_es: str
    sentiment: Literal["positive", "neutral", "negative", "mixed"]
    view_es: str


class DailyAnalysisPayload(BaseModel):
    headline_es: str
    briefing_es: str
    sectors: list[SectorView] = Field(default_factory=list)
    promising: list[PromisingPick] = Field(default_factory=list)
    discard: list[DiscardPick] = Field(default_factory=list)
    macro_view_es: str
    watch_list: list[WatchItem] = Field(default_factory=list)
    disclaimer_es: str


def mexico_today(now: datetime | None = None) -> date:
    """Return today's calendar date in ``America/Mexico_City``."""
    reference = now if now is not None else datetime.now(tz=UTC)
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=UTC)
    return reference.astimezone(MEXICO_TZ).date()


def _pct_change(current: Decimal, previous: Decimal) -> str | None:
    if previous <= 0:
        return None
    pct = ((current - previous) / previous) * Decimal("100")
    return str(pct.quantize(_PCT_QUANT, rounding=ROUND_HALF_UP))


def _collect_signals(dashboard_repo: DashboardRepository, limit: int) -> dict[str, list[dict[str, Any]]]:
    rows = dashboard_repo.get_latest_predictions()
    signals = select_signals(rows, dashboard_repo.get_signal_licenses(), limit=limit)
    return {key: signals[key] for key in ("promising", "discard", "crypto")}


def _collect_crypto(dashboard_repo: DashboardRepository) -> list[dict[str, Any]]:
    series_list = dashboard_repo.get_crypto_price_series(sparkline_limit=30)
    items: list[dict[str, Any]] = []
    for entry in series_list:
        closes: list[tuple[datetime, Decimal]] = entry["closes"]
        if not closes:
            continue
        latest_ts, latest_close = closes[-1]
        items.append(
            {
                "ticker": entry["ticker"],
                "name": entry["name"],
                "last_close": format(latest_close, "f"),
                "change_1d_pct": _pct_change(latest_close, closes[-2][1]) if len(closes) >= 2 else None,
                "change_7d_pct": _pct_change(latest_close, closes[-8][1]) if len(closes) >= 8 else None,
                "as_of": latest_ts.isoformat(),
            }
        )
    return items


def _collect_markets_overview(repository: LocalPostgresRepository) -> list[dict[str, Any]]:
    members = load_universe_document(MARKETS_UNIVERSE_FILE).members
    assets_by_ticker = {
        (asset.get("ticker") or "").upper(): asset
        for asset in repository.get_assets()
        if (asset.get("asset_class") or "").lower() in MARKET_ASSET_CLASSES
    }
    if not assets_by_ticker:
        return []

    price_pairs = repository.get_latest_price_pairs([asset["id"] for asset in assets_by_ticker.values()])
    items_by_ticker: dict[str, dict[str, Any]] = {}
    for member in members:
        ticker = member["ticker"].upper()
        asset = assets_by_ticker.get(ticker)
        if asset is None or price_pairs.empty:
            continue
        rows = price_pairs[price_pairs["asset_id"] == asset["id"]].sort_values("timestamp", ascending=False)
        if rows.empty:
            continue
        closes = [Decimal(str(value)) for value in rows["close"].tolist()]
        change_pct = _pct_change(closes[0], closes[1]) if len(closes) > 1 else None
        bar_ts = pd.Timestamp(rows["timestamp"].iloc[0])
        if bar_ts.tzinfo is not None:
            bar_ts = bar_ts.tz_convert("UTC")
        items_by_ticker[ticker] = {
            "ticker": member["ticker"],
            "name": member.get("name") or member["ticker"],
            "last": format(closes[0].quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP), "f"),
            "change_pct": change_pct,
            "as_of": bar_ts.date().isoformat(),
            "unit": member.get("unit") or "price",
            "currency": member.get("currency"),
        }

    groups: list[dict[str, Any]] = []
    for key, label in _MARKET_GROUPS:
        group_items = [
            items_by_ticker[member["ticker"].upper()]
            for member in members
            if member.get("group") == key and member["ticker"].upper() in items_by_ticker
        ]
        if group_items:
            groups.append({"key": key, "label": label, "items": group_items})
    return groups


def _collect_macro(macro_repo: MacroRepository) -> dict[str, Any]:
    if not macro_repo.tables_exist():
        return {"sections": [], "real_rate": None}

    series_ids = [series_id for _, _, ids in MACRO_SECTIONS for series_id in ids]
    observations = macro_repo.get_recent_observations(series_ids, limit=2)
    latest_by_id: dict[str, dict[str, Any] | None] = {}
    sections: list[dict[str, Any]] = []

    for key, label, ids in MACRO_SECTIONS:
        items: list[dict[str, Any]] = []
        for series_id in ids:
            spec = MACRO_SERIES_BY_ID[series_id]
            history = observations.get(series_id, [])
            latest = {"date": history[-1][0].isoformat(), "value": history[-1][1]} if history else None
            previous = {"date": history[-2][0].isoformat(), "value": history[-2][1]} if len(history) > 1 else None
            latest_by_id[series_id] = latest
            if latest is not None:
                items.append(
                    {
                        "series_id": spec.id,
                        "label": spec.label,
                        "country": spec.country,
                        "unit": spec.unit,
                        "latest": latest,
                        "previous": previous,
                    }
                )
        if items:
            sections.append({"key": key, "label": label, "items": items})

    cetes = latest_by_id.get("mx_cetes_364d")
    inflation = latest_by_id.get("mx_inflation_yoy")
    real_rate: dict[str, float] | None = None
    if cetes is not None and inflation is not None:
        real = ((1 + cetes["value"] / 100) / (1 + inflation["value"] / 100) - 1) * 100
        real_rate = {
            "cetes_364d": round(cetes["value"], 2),
            "inflation": round(inflation["value"], 2),
            "real_rate": round(real, 2),
        }

    return {"sections": sections, "real_rate": real_rate}


def _collect_news_digests(llm_repo: LlmRepository, as_of_date: date) -> list[dict[str, Any]]:
    """The last day of digests, newest first: the analysis reads what happened
    since the previous one instead of only the last two hours of news. Digests
    from before yesterday are old news and stay out."""
    if not llm_repo.tables_exist():
        return []
    rows = llm_repo.list_outputs(DIGEST_KIND, limit=MAX_DIGESTS)
    return [
        {"as_of": row["as_of"].isoformat(), "payload": row["payload"]}
        for row in rows
        if rows[0]["as_of"] - row["as_of"] <= DIGEST_LOOKBACK
        and row["as_of"].date() >= as_of_date - timedelta(days=1)
    ]


def collect_public_analysis_inputs(
    repository: LocalPostgresRepository,
    llm_repo: LlmRepository,
    *,
    as_of_date: date,
    signals_limit: int = DEFAULT_SIGNALS_LIMIT,
) -> dict[str, Any]:
    """Assemble strictly PUBLIC market, macro, signal, crypto, and news inputs."""
    dashboard_repo = DashboardRepository(pool=repository.pool, connection=repository.connection)
    macro_repo = MacroRepository(pool=repository.pool, connection=repository.connection)

    return {
        "as_of_date": as_of_date.isoformat(),
        "signals": _collect_signals(dashboard_repo, signals_limit),
        "crypto": _collect_crypto(dashboard_repo),
        "markets": _collect_markets_overview(repository),
        "macro": _collect_macro(macro_repo),
        "news_digests": _collect_news_digests(llm_repo, as_of_date),
    }


def _has_any_public_data(inputs: Mapping[str, Any]) -> bool:
    signals = inputs.get("signals") or {}
    has_signals = bool(signals.get("promising") or signals.get("discard") or signals.get("crypto"))
    has_crypto = bool(inputs.get("crypto"))
    has_markets = bool(inputs.get("markets"))
    macro = inputs.get("macro") or {}
    has_macro = bool(macro.get("sections"))
    has_digest = bool(inputs.get("news_digests"))
    return any((has_signals, has_crypto, has_markets, has_macro, has_digest))


def build_daily_analysis_prompt(inputs: Mapping[str, Any]) -> str:
    """Build the analysis prompt from public-only market data."""
    serialized = json.dumps(inputs, ensure_ascii=False, indent=2)
    return (
        "Eres un analista cuantitativo y macroeconómico que prepara un reporte diario "
        "estrictamente informativo para un solo usuario en México.\n"
        "Instrucciones obligatorias:\n"
        "- Escribe en español neutro de México (sin voseo).\n"
        "- Este contenido es exclusivamente informativo y NUNCA debe redactarse como asesoría "
        "personal de inversión ni recomendación de compra o venta. Incluye de forma explícita "
        "en disclaimer_es que es contenido informativo generado por IA y no es asesoría de inversión.\n"
        "- Usa ÚNICAMENTE los datos proporcionados abajo. No inventes precios, tasas, porcentajes, "
        "emisoras ni eventos.\n"
        "- Si alguna sección viene vacía o sin datos (por ejemplo macro, cripto o resumen de noticias), "
        "indícalo explícitamente en lugar de suponer o completar.\n"
        "- Devuelve JSON válido que cumpla el esquema:\n"
        "  * headline_es: titular breve del panorama del día.\n"
        "  * briefing_es: 1 a 2 párrafos claros con el panorama general.\n"
        "  * sectors: hasta 6 sectores con noticias o movimientos relevantes, con sector_es, sentiment "
        "(positive | neutral | negative | mixed) y view_es (qué pasó y cómo podría afectar al sector, "
        "en condicional). Cruza los resúmenes de noticias del último día con precios y señales, y di "
        "cuando se contradigan.\n"
        "  * promising: emisoras con señal BUY del modelo, con ticker, thesis_es, risks_es, "
        "model_signal y model_confidence.\n"
        "  * discard: emisoras con señal SELL del modelo, con ticker, reason_es, model_signal "
        "y model_confidence.\n"
        "  * macro_view_es: lectura breve de inflación, tasas y tasa real (o indicar si faltan datos).\n"
        "  * watch_list: emisoras o activos a vigilar con ticker y why_es.\n"
        "  * disclaimer_es: aviso informativo claro ('no es asesoría de inversión').\n\n"
        f"Datos públicos del día:\n{serialized}\n"
    )


def _output_exists(
    llm_repo: LlmRepository,
    *,
    kind: str,
    subject: str | None,
    as_of_date: date,
    prompt_version: str,
) -> bool:
    normalized = datetime(as_of_date.year, as_of_date.month, as_of_date.day, tzinfo=UTC)
    with llm_repo._cursor() as cur:
        cur.execute(
            "SELECT 1 FROM llm_outputs "
            "WHERE kind = %s AND coalesce(subject, '') = coalesce(%s, '') "
            "AND as_of = %s AND prompt_version = %s LIMIT 1",
            (kind, subject, normalized, prompt_version),
        )
        return cur.fetchone() is not None


def _skip_result(*, reason: str, model: str, as_of_date: date) -> dict[str, Any]:
    return {
        "status": "skipped",
        "reason": reason,
        "model": model,
        "as_of": as_of_date.isoformat(),
        "prompt_version": DAILY_ANALYSIS_PROMPT_VERSION,
        "output_id": None,
    }


def generate_daily_analysis(
    repository: LocalPostgresRepository,
    llm_repo: LlmRepository,
    client: GeminiClient,
    *,
    now: datetime | None = None,
    signals_limit: int = DEFAULT_SIGNALS_LIMIT,
) -> dict[str, Any]:
    """Generate and persist today's public-data daily analysis once per Mexico City day."""
    today_mx = mexico_today(now)
    model = client.config.spec_for_role(DAILY_ANALYSIS_ROLE).model

    if not client.config.configured:
        return _skip_result(reason="not_configured", model=model, as_of_date=today_mx)

    if not llm_repo.tables_exist():
        return _skip_result(reason="migration_0019_pending", model=model, as_of_date=today_mx)

    if _output_exists(
        llm_repo,
        kind=DAILY_ANALYSIS_KIND,
        subject=None,
        as_of_date=today_mx,
        prompt_version=DAILY_ANALYSIS_PROMPT_VERSION,
    ):
        return _skip_result(reason="already_exists", model=model, as_of_date=today_mx)

    inputs = collect_public_analysis_inputs(
        repository,
        llm_repo,
        as_of_date=today_mx,
        signals_limit=signals_limit,
    )
    if not _has_any_public_data(inputs):
        return _skip_result(reason="no_public_data", model=model, as_of_date=today_mx)

    prompt = build_daily_analysis_prompt(inputs)
    # Every model here has 20 free requests a day and gets up to 3 of them (at
    # most 30 minutes for the whole chain) before the next one takes over. The
    # stored row says which one answered.
    candidates = client.config.analysis_models()
    result = None
    failure: GeminiCallFailed | None = None
    for candidate in candidates:
        try:
            result = client.generate_json(
                candidate, prompt, DailyAnalysisPayload, kind=DAILY_ANALYSIS_KIND
            )
            model = candidate
            break
        except GeminiNotConfigured:
            return _skip_result(reason="not_configured", model=model, as_of_date=today_mx)
        except BudgetExceeded:
            continue
        except GeminiCallFailed as exc:
            failure = exc
    if result is None:
        if failure is not None:
            raise failure
        return _skip_result(reason="budget_exceeded", model=candidates[-1], as_of_date=today_mx)

    output_id = llm_repo.insert_output(
        kind=DAILY_ANALYSIS_KIND,
        subject=None,
        as_of=today_mx,
        model=model,
        prompt_version=DAILY_ANALYSIS_PROMPT_VERSION,
        payload=result.model_dump(mode="json"),
    )
    return {
        "status": "ok",
        "reason": None,
        "model": model,
        "as_of": today_mx.isoformat(),
        "prompt_version": DAILY_ANALYSIS_PROMPT_VERSION,
        "output_id": output_id,
    }
