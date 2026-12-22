"""The report contract between operational jobs and their consumers (B0.1).

The daily cycle exited 1 every day because ``ops.notify_operational_job`` called
``len()`` on an integer ``errors`` count written by the macro and market cap jobs.
"""

from __future__ import annotations

import json

import psycopg
import pytest

from collector import run_dividend_job, run_macro_job, run_market_cap_job
from ops.notify_operational_job import build_notification_payload
from ops.retrain_batched import _classify
from ops.telegram_notifier import render_operational_message
from tests.test_macro_pipeline import FakeMacroRepository
from tests.test_market_cap_job import FakeRepository, fake_factory


def test_notifier_reads_a_legacy_integer_error_count_without_crashing(tmp_path) -> None:
    (tmp_path / "macro_job.json").write_text(json.dumps({"status": "ok", "series": {}, "errors": 2}))

    payload = build_notification_payload(tmp_path, status="success")

    assert payload["reports"][0]["failed"] == 0  # per-item errors are not a job failure
    assert payload["reports"][0]["error_count"] == 2
    assert "<code>macro_job.json</code>: failed=0 errors=2" in render_operational_message(payload)


def test_notifier_shows_why_a_report_was_skipped_or_failed(tmp_path) -> None:
    (tmp_path / "macro_job.json").write_text(
        json.dumps({"status": "skipped", "reason": "macro tables are missing", "errors": []})
    )

    payload = build_notification_payload(tmp_path, status="success")
    message = render_operational_message(payload)

    assert payload["reports"][0]["status"] == "skipped"
    assert "macro_job.json</code>: skipped (macro tables are missing)" in message


def test_macro_job_lists_each_failed_series_as_an_issue_without_a_failed_count() -> None:
    def fred_fetch(*args: object) -> str:
        raise RuntimeError("fred down")

    report = run_macro_job.run_macro_job(
        FakeMacroRepository(), fred_fetch=fred_fetch, banxico_fetch=fred_fetch, banxico_token=""
    )

    fred_errors = [issue for issue in report["errors"] if issue["item"].startswith("us_")]
    assert fred_errors and all(issue["reason"] == "RuntimeError: fred down" for issue in fred_errors)
    assert "failed" not in report  # per-series problems stay non-fatal


def test_market_cap_job_lists_each_problem_as_an_issue() -> None:
    report = run_market_cap_job.run_market_cap_job(
        FakeRepository(["AAPL"]), ticker_factory=fake_factory(failing={"AAPL"})
    )

    assert {"item": "us:AAPL", "reason": "RuntimeError: yahoo down"} in report["errors"]
    assert "failed" not in report


@pytest.mark.parametrize(
    "job", [run_macro_job, run_market_cap_job, run_dividend_job], ids=["macro", "market_cap", "dividends"]
)
def test_an_unreachable_database_is_a_failure_not_a_skip(job, monkeypatch, tmp_path) -> None:
    def refuse(*args, **kwargs):
        raise psycopg.OperationalError("the database system is starting up")

    monkeypatch.setattr(job.psycopg, "connect", refuse)
    out = tmp_path / "report.json"

    exit_code = job.main(["--out", str(out)])

    report = json.loads(out.read_text(encoding="utf-8"))
    assert exit_code == 1
    assert report["status"] == "failed"
    assert report["failed"] == 1
    assert "database unavailable" in report["reason"]


def test_retrain_classifier_accepts_a_legacy_integer_error_count() -> None:
    assert _classify({"errors": 3, "attempted": 0}, "AAPL")[0] == "no_dataset"


def test_daily_cycle_notification_renders_the_real_job_reports(tmp_path, monkeypatch) -> None:
    """End to end: the reports the two jobs write are read and rendered without errors."""
    monkeypatch.setattr(run_macro_job.psycopg, "connect", lambda *a, **k: (_ for _ in ()).throw(psycopg.Error()))
    assert run_macro_job.main(["--out", str(tmp_path / "macro_job.json")]) == 1
    market_caps = run_market_cap_job.run_market_cap_job(
        FakeRepository(["AAPL"]), ticker_factory=fake_factory(failing={"AAPL"})
    )
    (tmp_path / "market_cap_job.json").write_text(json.dumps(market_caps))

    payload = build_notification_payload(tmp_path, status="success")
    message = render_operational_message(payload)

    assert payload["title"] == "Faro operational job failed"
    assert "- us:AAPL: RuntimeError: yahoo down" in message
