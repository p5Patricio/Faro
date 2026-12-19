"""FRED (St. Louis Fed) series.

With ``FRED_API_KEY`` set, series come from the official API
(``api.stlouisfed.org``, free key). Without it, the keyless ``fredgraph.csv``
endpoint is tried; its CDN answers 403 to non-browser clients, so that path is
a best-effort fallback and a 403 is reported with a hint to set the key.

``parse_fred_csv`` is pure and ``fetch_fred_series`` takes an injectable
``fetch`` function, so tests feed fixtures and never open a socket. Network and
parse errors propagate to the caller (``collector/run_macro_job.py`` isolates
them per series). Not registered in ``collector.providers.registry``: it does
not satisfy the ``PriceProvider`` protocol.
"""

from __future__ import annotations

import csv
import io
import math
import os
from collections.abc import Callable
from datetime import date, timedelta

import requests

FRED_CSV_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv"
FRED_API_URL = "https://api.stlouisfed.org/fred/series/observations"
FRED_API_KEY_ENV = "FRED_API_KEY"
REQUEST_TIMEOUT_SECONDS = 30

Observation = tuple[date, float]
FredFetch = Callable[[str, date | None], str]

# A year-over-year value needs the same month one year earlier; fetch a little
# more than 12 months before the requested start so the first month is covered.
_YOY_EXTRA_LOOKBACK_DAYS = 400


def fetch_fred_csv(series_id: str, start: date | None = None) -> str:
    """CSV text in the ``fredgraph.csv`` shape, from the API when a key is set."""
    api_key = os.environ.get(FRED_API_KEY_ENV, "").strip()
    if api_key:
        return _fetch_fred_api_csv(series_id, start, api_key)
    params = {"id": series_id}
    if start is not None:
        params["cosd"] = start.isoformat()
    response = requests.get(FRED_CSV_URL, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
    if response.status_code == 403:
        raise RuntimeError(f"FRED refused the keyless download (HTTP 403); set {FRED_API_KEY_ENV}")
    response.raise_for_status()
    return response.text


def _fetch_fred_api_csv(series_id: str, start: date | None, api_key: str) -> str:
    params = {"series_id": series_id, "api_key": api_key, "file_type": "json"}
    if start is not None:
        params["observation_start"] = start.isoformat()
    response = requests.get(FRED_API_URL, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
    if not response.ok:
        # Never let the key reach logs or reports through the request URL.
        raise RuntimeError(f"FRED API error for {series_id}: HTTP {response.status_code}")
    return fred_api_json_to_csv(series_id, response.json())


def fred_api_json_to_csv(series_id: str, payload: dict) -> str:
    """Normalize an API ``observations`` payload to the ``fredgraph.csv`` shape so
    one parser (``parse_fred_csv``) serves both endpoints."""
    observations = payload.get("observations")
    if not isinstance(observations, list):
        raise ValueError("Unexpected FRED API payload")
    lines = [f"observation_date,{series_id}"]
    lines += [f"{row['date']},{row['value']}" for row in observations]
    return "\n".join(lines) + "\n"


def parse_fred_csv(text: str) -> list[Observation]:
    """Parse ``observation_date,<ID>`` (older exports: ``DATE,<ID>``) into
    ascending ``(date, value)`` pairs. FRED marks a missing value with ``.``;
    those rows are skipped."""
    rows = list(csv.reader(io.StringIO(text.strip())))
    if not rows or len(rows[0]) < 2 or rows[0][0].strip() not in {"observation_date", "DATE"}:
        raise ValueError("Unexpected FRED CSV header")

    observations: list[Observation] = []
    for row in rows[1:]:
        if len(row) < 2:
            continue
        raw_value = row[1].strip()
        if raw_value in {"", "."}:
            continue
        value = float(raw_value)
        if not math.isfinite(value):
            continue
        observations.append((date.fromisoformat(row[0].strip()), value))
    return sorted(observations)


def year_over_year(levels: list[Observation]) -> list[Observation]:
    """12-month % change of a monthly index: ``(level / level a year ago - 1) * 100``.
    Months without a reading twelve months earlier produce no value."""
    by_month = {(day.year, day.month): value for day, value in levels}
    result: list[Observation] = []
    for day, value in levels:
        previous = by_month.get((day.year - 1, day.month))
        if previous:
            result.append((day, round((value / previous - 1) * 100, 4)))
    return result


def fetch_fred_series(
    series_id: str,
    *,
    start: date | None = None,
    transform: str | None = None,
    fetch: FredFetch = fetch_fred_csv,
) -> list[Observation]:
    """Observations of one FRED series, ascending. With ``transform="yoy"`` the
    index levels are converted to their year-over-year % change."""
    fetch_start = start
    if transform == "yoy" and start is not None:
        fetch_start = start - timedelta(days=_YOY_EXTRA_LOOKBACK_DAYS)
    observations = parse_fred_csv(fetch(series_id, fetch_start))
    return year_over_year(observations) if transform == "yoy" else observations
