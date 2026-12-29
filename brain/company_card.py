"""Company card: what a share costs against what the company earns, and how solid the numbers are.

The P/E is market value / net income of the last twelve months, both for the whole company.
Neither depends on the number of shares, so a split cannot distort it: stored prices are
restated for splits and the share counts in old filings are not.

Descriptive only. It never says whether to buy.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from decimal import Decimal
from statistics import median
from typing import Any

QUARTER_DAYS = range(76, 112)  # 12 to 16 weeks: some companies do not use calendar quarters
YEAR_DAYS = range(350, 381)
MAX_AGE_DAYS = 400
MAX_GROWTH = 0.15  # nobody grows faster than this for decades
MIN_PEERS = 5
REPAIR_TOLERANCE = Decimal("0.05")

Row = dict[str, Any]  # {"period_end", "fiscal_period", "filed_date", "value"}


def _days(later: Row, earlier: Row) -> int:
    return (later["period_end"] - earlier["period_end"]).days


def _last_annual_report(rows: list[Row]) -> list[Row]:
    annual = [row for row in rows if row["fiscal_period"] == "FY"]
    if not annual:
        return []
    filed = max(row["filed_date"] for row in annual)
    report = [row for row in annual if row["filed_date"] == filed]
    return sorted(report, key=lambda row: row["period_end"], reverse=True)


def _lists_quarters(report: list[Row]) -> bool:
    """Some annual reports also list single quarters under the same label, and then the
    newest "annual" figure stored is really the fourth quarter."""
    return len(report) > 1 and _days(report[0], report[1]) in QUARTER_DAYS


def _quarters(rows: list[Row]) -> list[Row]:
    """One row per quarter end, newest first, as last filed."""
    latest: dict[date, Row] = {}
    for row in sorted(rows, key=lambda row: row["filed_date"]):
        if row["fiscal_period"] != "FY":
            latest[row["period_end"]] = row
    return sorted(latest.values(), key=lambda row: row["period_end"], reverse=True)


def repair_annual(rows: list[Row], profit: list[Row]) -> list[Row]:
    """Replace an "annual" figure that is really the fourth quarter. The proof is ``ProfitLoss``,
    the year's result before minority partners: it matches the three quarters plus that figure
    and not the figure alone."""
    report = _last_annual_report(rows)
    if not report or _lists_quarters(report):
        return rows
    last = report[0]
    before = [row["value"] for row in _quarters(rows) if 0 < _days(last, row) < 300]
    whole = next((row["value"] for row in _last_annual_report(profit) if row["period_end"] == last["period_end"]), None)
    if len(before) != 3 or not whole:
        return rows
    year = sum(before, last["value"])
    if abs(year / whole - 1) > REPAIR_TOLERANCE or abs(last["value"] / whole - 1) <= REPAIR_TOLERANCE:
        return rows
    return [{**row, "value": year} if row is last else row for row in rows]


def last_twelve_months(rows: list[Row], today: date) -> dict[str, Any] | None:
    """Net income of the last twelve months known, or ``None`` when it cannot be put together
    or is too old. Year + new quarters - the same quarters of the year before."""
    report = _last_annual_report(rows)
    if not report:
        return None
    if _lists_quarters(report):
        four = report[:4]
        if len(four) < 4 or any(_days(four[i], four[i + 1]) not in QUARTER_DAYS for i in range(3)):
            return None
        total = sum((row["value"] for row in four), Decimal(0))
    else:
        total = report[0]["value"]
    last, months = report[0], "año fiscal"
    quarters = _quarters(rows)
    for new in reversed([row for row in quarters if row["period_end"] > report[0]["period_end"]]):
        same = next((row for row in quarters if _days(new, row) in YEAR_DAYS), None)
        if same is None or _days(new, last) not in QUARTER_DAYS:
            break
        total += new["value"] - same["value"]
        last, months = new, "últimos 12 meses"
    if (today - last["period_end"]).days > MAX_AGE_DAYS:
        return None
    return {"value": total, "period_end": last["period_end"], "basis": months}


def eps_growth(income: list[Row], shares: list[Row]) -> dict[str, Any] | None:
    """Yearly growth of earnings per share inside the last annual report. One report restates
    all its years to the same shares, so a split between years does not show up as a fall."""
    report = _last_annual_report(income)
    if len(report) < 2 or _lists_quarters(report):
        return None
    counts = {row["period_end"]: row["value"] for row in shares
              if row["fiscal_period"] == "FY" and row["filed_date"] == report[0]["filed_date"]}
    years = [row for row in report if counts.get(row["period_end"])]
    if len(years) < 2 or years[0] is not report[0]:
        return None
    span = round(_days(years[0], years[-1]) / 365.25)
    first, last = (float(row["value"] / counts[row["period_end"]]) for row in (years[-1], years[0]))
    if span < 1 or first <= 0 or last <= 0:
        return None
    return {"pct": round(((last / first) ** (1 / span) - 1) * 100, 1), "years": span,
            "from": years[-1]["period_end"], "to": years[0]["period_end"]}


def payback_years(pe: float | None, growth_pct: float | None = None) -> float | None:
    """Years of earnings that add up to today's price, with earnings flat or growing."""
    if pe is None:
        return None
    if growth_pct is None:
        return round(pe, 1)
    growth = min(growth_pct / 100, MAX_GROWTH)
    if growth <= 0:
        return None
    return round(math.log1p(pe * growth / (1 + growth)) / math.log1p(growth), 1)


def _median(values: list[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return round(median(known), 2) if len(known) >= MIN_PEERS else None


def peer_medians(ticker: str, peers: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Medians of the other companies in the sector, or of all of them when the sector is small."""
    sector = peers[ticker]["sector"]
    others = {key: peer for key, peer in peers.items() if key != ticker}
    group = [peer for peer in others.values() if sector and peer["sector"] == sector and peer["pe"] is not None]
    same_sector = len(group) >= MIN_PEERS
    chosen = [peer for peer in others.values() if peer["sector"] == sector] if same_sector else list(others.values())
    return {"scope": sector if same_sector else None, "count": len(chosen),
            **{key: _median([peer[key] for peer in chosen]) for key in ("pe", "roe", "debt_to_equity")}}


def quality_and_price(company: dict[str, Any], medians: dict[str, Any]) -> dict[str, Any]:
    """Which side of its peers a company falls on, with each comparison behind it."""
    checks = []
    if company["piotroski"] is not None:
        checks.append({"key": "piotroski", "value": company["piotroski"], "reference": 6,
                       "ok": company["piotroski"] >= 6})
    if company["roe"] is not None and medians["roe"] is not None:
        checks.append({"key": "roe", "value": company["roe"], "reference": medians["roe"],
                       "ok": company["roe"] >= medians["roe"]})
    if company["debt_to_equity"] is not None and medians["debt_to_equity"] is not None:
        checks.append({"key": "debt_to_equity", "value": company["debt_to_equity"],
                       "reference": medians["debt_to_equity"],
                       "ok": company["debt_to_equity"] <= medians["debt_to_equity"]})
    passed = sum(check["ok"] for check in checks)
    return {
        "checks": checks,
        # None: too few comparisons, or as many good as bad.
        "solid": passed * 2 > len(checks) if len(checks) >= 2 and passed * 2 != len(checks) else None,
        "cheap": company["pe"] <= medians["pe"] if company["pe"] is not None and medians["pe"] is not None else None,
    }


def traits(company: dict[str, Any], medians: dict[str, Any]) -> list[str]:
    """What the numbers look like today; a company can have several traits or none."""
    found = []
    if company["growth"] and company["growth"]["pct"] >= 10:
        found.append("crecimiento")
    if company["pe"] is not None and medians["pe"] is not None and company["pe"] <= medians["pe"] * 0.75:
        found.append("valor")
    if company["dividend_yield"] is not None and company["dividend_yield"] >= 3:
        found.append("dividendos")
    return found


def describe(
    facts: dict[str, list[Row]], market_cap: Decimal | None, sector: str | None, today: date,
    piotroski: float | None = None, dividend_yield: float | None = None,
) -> dict[str, Any]:
    """Figures of one company; each one is ``None`` when it is missing or has no meaning."""
    # ProfitLoss includes the part of minority partners: used only without the usual figure.
    income, rows, concept = None, [], ""
    for concept in ("NetIncomeLoss", "ProfitLoss"):
        rows = repair_annual(facts.get(concept, []), facts.get("ProfitLoss", []))
        if income := last_twelve_months(rows, today):
            break

    def balance(*concepts: str) -> Row | None:
        for concept in concepts:
            known = [row for row in facts.get(concept, []) if today - row["period_end"] <= timedelta(days=MAX_AGE_DAYS)]
            if known:
                return max(known, key=lambda row: (row["period_end"], row["filed_date"]))
        return None

    equity, debt = balance("StockholdersEquity"), balance("LongTermDebtNoncurrent", "LongTermDebt")
    positive = equity is not None and equity["value"] > 0
    earns = income is not None and income["value"] > 0
    pe = round(float(market_cap / income["value"]), 1) if market_cap and income and earns else None
    growth = eps_growth(rows, facts.get("WeightedAverageNumberOfDilutedSharesOutstanding", [])) if income else None
    # A bank lends out its deposits: debt and Piotroski do not mean the same there.
    bank = sector == "Financials"
    # Piotroski reads the same annual figures, so it is wrong wherever they had to be rebuilt.
    rebuilt = rows is not facts.get(concept, []) or _lists_quarters(_last_annual_report(rows))
    return {
        "sector": sector, "pe": pe, "income": income, "loss": income is not None and not earns, "growth": growth,
        "payback_years": payback_years(pe),
        "pb": round(float(market_cap / equity["value"]), 2) if market_cap and equity and positive else None,
        "payback_years_growing": payback_years(pe, growth["pct"]) if growth else None,
        "roe": round(float(income["value"] / equity["value"]) * 100, 1) if income and equity and positive else None,
        "debt_to_equity": round(float(debt["value"] / equity["value"]), 2) if debt and equity and positive and not bank
        else None,
        "piotroski": None if bank or rebuilt or piotroski is None else int(piotroski),
        "dividend_yield": dividend_yield,
    }
