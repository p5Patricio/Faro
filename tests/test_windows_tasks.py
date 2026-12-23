"""Windows Task Scheduler counterpart of the systemd units."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from ops import windows_tasks as wt

UNITS = wt.REPO_ROOT / "ops" / "linux" / "systemd"
NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}
windows_only = pytest.mark.skipif(os.name != "nt", reason="needs Windows")


def _xml(name: str) -> ET.Element:
    text = wt.build_task_xml(name, user="PC\\Ana & Co", pythonw=Path("C:/p y/pythonw.exe"))
    return ET.fromstring(text.split("?>", 1)[1])


def _text(root: ET.Element, path: str) -> str | None:
    return root.findtext("/".join(f"t:{part}" for part in path.split("/")), namespaces=NS)


def test_every_systemd_unit_has_a_windows_task() -> None:
    assert {path.stem for path in UNITS.glob("*.timer")} == set(wt.JOBS)
    assert {path.stem for path in UNITS.glob("*.service")} == set(wt.JOBS) | set(wt.SERVICES)


@pytest.mark.parametrize(
    ("name", "on_calendar", "start", "interval", "duration"),
    [
        ("faro-daily-cycle", "*-*-* 06:20:00", "06:20:00", None, None),
        ("faro-daily-analysis", "*-*-* 07:30:00", "07:30:00", None, None),
        ("faro-backup", "*-*-* 21:00:00", "21:00:00", None, None),
        ("faro-weekly-retrain", "Sun *-*-* 06:40:00", "06:40:00", None, None),
        ("faro-fundamentals", "Mon *-*-* 05:40:00", "05:40:00", None, None),
        ("faro-news", "*-*-* 06..23:05:00", "06:05:00", "PT1H", "PT17H30M"),
        ("faro-news-digest", "*-*-* 07..23/2:15:00", "07:15:00", "PT2H", "PT16H30M"),
        ("faro-finance-bot", "*-*-* *:00/15:00", "00:00:00", "PT15M", None),
    ],
)
def test_schedule_matches_the_systemd_timer(name, on_calendar, start, interval, duration) -> None:
    assert f"OnCalendar={on_calendar}\n" in (UNITS / f"{name}.timer").read_text(encoding="utf-8")
    trigger = _xml(name).find("t:Triggers/*", NS)
    assert _text(trigger, "StartBoundary").endswith(f"T{start}")
    assert _text(trigger, "Repetition/Interval") == interval
    assert _text(trigger, "Repetition/Duration") == duration
    weekday = {"Sun": "Sunday", "Mon": "Monday"}.get(on_calendar[:3])
    days = trigger.find("t:ScheduleByWeek/t:DaysOfWeek", NS)
    assert ([day.tag.split("}")[1] for day in days] if days is not None else []) == ([weekday] if weekday else [])


def test_jobs_have_a_time_limit_and_services_start_at_logon_without_one() -> None:
    for name in wt.JOBS:
        assert re.fullmatch(r"PT\d+M", _text(_xml(name), "Settings/ExecutionTimeLimit"))
    for name in wt.SERVICES:
        assert _text(_xml(name), "Settings/ExecutionTimeLimit") == "PT0S"
        assert _text(_xml(name), "Triggers/LogonTrigger/UserId") == "PC\\Ana & Co"


def _run(tmp_path: Path, call: str) -> subprocess.Popen:
    code = f"import sys; from pathlib import Path; from ops import windows_tasks as wt; logs = Path({str(tmp_path)!r}); {call}"
    return subprocess.Popen([sys.executable, "-c", code], cwd=wt.REPO_ROOT)


def _log(tmp_path: Path) -> str:
    return (tmp_path / "faro-x.log").read_text(encoding="utf-8")


@windows_only
def test_a_failing_step_does_not_stop_the_chain_but_is_reported(tmp_path: Path) -> None:
    steps = "[[wt.python_exe(), '-c', 'import sys; print(\"señal\"); sys.exit(3)'], [wt.python_exe(), '-c', 'print(\"second\")']]"
    assert _run(tmp_path, f"sys.exit(wt.run_job('faro-x', {steps}, 60, logs_dir=logs))").wait(60) == 3
    assert "señal" in _log(tmp_path) and "second" in _log(tmp_path)


HEARTBEAT = "import time\nwhile True:\n    open({beat!r}, 'a').write('x'); time.sleep(0.1)\n"


def _assert_silent(beat: Path) -> None:
    time.sleep(0.5)
    size = beat.stat().st_size
    time.sleep(0.6)
    assert beat.stat().st_size == size > 0


@windows_only
def test_time_limit_ends_the_job_and_its_children(tmp_path: Path) -> None:
    beat = tmp_path / "beat"
    child = f"import subprocess, sys; subprocess.run([sys.executable, '-c', {HEARTBEAT.format(beat=str(beat))!r}])"
    assert _run(tmp_path, f"sys.exit(wt.run_job('faro-x', [[wt.python_exe(), '-c', {child!r}]], 3, logs_dir=logs))").wait(60) == 124
    _assert_silent(beat)
    assert "time limit" in _log(tmp_path)


@windows_only
def test_ending_the_task_process_stops_its_service(tmp_path: Path) -> None:
    beat = tmp_path / "beat"
    process = _run(tmp_path, f"wt.run_service('faro-x', [], [wt.python_exe(), '-c', {HEARTBEAT.format(beat=str(beat))!r}], logs_dir=logs)")
    deadline = time.monotonic() + 30
    while not beat.exists() and time.monotonic() < deadline:
        time.sleep(0.05)
    process.kill()
    process.wait(10)
    _assert_silent(beat)


def test_service_restarts_after_a_failure_and_stops_after_a_clean_exit(tmp_path: Path) -> None:
    codes, waits = iter([1, 1, 0]), []
    wt.run_service("faro-x", [], ["server"], logs_dir=tmp_path, execute=lambda *_: next(codes), sleep=waits.append)
    assert waits == [5, 10]


@windows_only
def test_python_children_run_at_full_speed() -> None:
    probe = (
        "import ctypes, subprocess, sys\nfrom ctypes import wintypes as w\n"
        "s = (w.ULONG * 3)(1, 0, 0); k = ctypes.WinDLL('kernel32')\n"
        "k.GetProcessInformation.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]\n"
        "assert k.GetProcessInformation(-1, 4, s, 12); print(s[1], s[2])"
    )
    parent = f"import subprocess, sys; subprocess.run([sys.executable, '-c', {probe!r}])"
    result = subprocess.run([sys.executable, "-c", parent], env=wt.child_environment(), capture_output=True, text=True)
    assert result.stdout.split() == ["1", "0"], result.stderr


@windows_only
def test_a_log_open_in_another_program_does_not_stop_the_job(tmp_path: Path) -> None:
    log = tmp_path / "faro-x.log"
    log.write_text("o" * (wt.MAX_LOG_BYTES + 1), encoding="utf-8")
    with log.open(encoding="utf-8"):
        assert _run(tmp_path, "sys.exit(wt.run_job('faro-x', [[wt.python_exe(), '-c', 'print(1)']], 60, logs_dir=logs))").wait(60) == 0
