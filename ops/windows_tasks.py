"""Faro's scheduled jobs and services on native Windows (Task Scheduler).

Counterpart of ``ops/linux/systemd``: same names, schedules and commands.

    .venv\\Scripts\\python.exe -m ops.windows_tasks register [--dry-run]
    .venv\\Scripts\\python.exe -m ops.windows_tasks unregister

Each task runs ``pythonw -m ops.windows_tasks run <name>``, which starts the
real command without a window and appends its output to ``logs/<name>.log``.
The wrapper and its children share a job object: when the wrapper ends for any
reason (time limit, "End task", crash), Windows ends the children too.
"""

from __future__ import annotations

import argparse
import contextlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import IO
from xml.sax.saxutils import escape

from ops.windows_site.sitecustomize import use_full_speed

REPO_ROOT = Path(__file__).resolve().parents[1]
LOGS_DIR = REPO_ROOT / "logs"
SITE_DIR = REPO_ROOT / "ops" / "windows_site"
TASK_FOLDER = "\\Faro\\"
MAX_LOG_BYTES = 2_000_000
TIME_LIMIT_EXIT_CODE = 124
NOT_STARTED_EXIT_CODE = 127
_MAX_RESTART_DELAY_SECONDS = 60
_STABLE_SECONDS = 300

Argv = list[str]


@dataclass(frozen=True)
class Job:
    start: str  # HH:MM
    limit_minutes: int
    modules: tuple[tuple[str, ...], ...]  # `python -m` argv, run in order
    weekday: str | None = None
    every: str | None = None  # ISO 8601 repetition interval
    during: str | None = None  # ISO 8601 repetition window; None repeats forever


JOBS: dict[str, Job] = {
    "faro-daily-cycle": Job("06:20", 60, (("ops.run_local_scheduler", "--job", "full"),)),
    "faro-daily-analysis": Job("07:30", 60, (("ops.daily_analysis",),)),
    "faro-backup": Job("21:00", 30, (("ops.backup_db",),)),
    # Same chain as ops/linux/weekly_retrain_all.sh: a failing step does not stop it.
    "faro-weekly-retrain": Job(
        "06:40",
        360,
        (
            ("ops.materialize_fundamentals_batch", "--out", "artifacts/weekly_materialize_fundamentals.json"),
            ("ops.materialize_technical_alpha_batch", "--out", "artifacts/weekly_materialize_technical_alpha.json"),
            ("ops.materialize_sentiment_batch", "--out", "artifacts/weekly_materialize_sentiment.json"),
            ("ops.retrain_batched", "--feature-set", "fundamental_v1",
             "--targets-file", "config/targets.stocks.json", "--scopes", "local"),
            ("ops.run_local_scheduler", "--job", "full_retrain", "--scopes", "local"),
        ),
        weekday="Sunday",
    ),
    "faro-fundamentals": Job(
        "05:40",
        60,
        (("collector.run_fundamental_ingestion", "--out", "artifacts/fund_coverage_weekly.json"),),
        weekday="Monday",
    ),
    "faro-news": Job("06:05", 50, (("ops.ingest_news",),), every="PT1H", during="PT17H30M"),
    "faro-news-digest": Job("07:15", 30, (("ops.news_digest",),), every="PT2H", during="PT16H30M"),
    "faro-finance-bot": Job("00:00", 10, (("ops.finance_bot",),), every="PT15M"),
}
SERVICES = ("faro-api", "faro-ui")


def python_exe() -> str:
    return str(Path(sys.executable).with_name("python.exe"))


def child_environment() -> dict[str, str]:
    paths = [str(SITE_DIR), os.environ.get("PYTHONPATH", "")]
    return {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(path for path in paths if path),
        "PYTHONUTF8": "1",
        "PYTHONUNBUFFERED": "1",
    }


def _wait_for_db() -> Argv:
    return [python_exe(), "-m", "db.wait", "--timeout", "180"]


def _service_commands(name: str) -> tuple[list[Argv], Argv, Path]:
    """Commands to run before the server, the server itself, and its folder."""
    if name == "faro-api":
        server = [python_exe(), "-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", "47318"]
        return [_wait_for_db()], server, REPO_ROOT
    ui = REPO_ROOT / "ui"
    node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
    vite = str(ui / "node_modules" / "vite" / "bin" / "vite.js")
    build = [[node, str(ui / "node_modules" / "typescript" / "bin" / "tsc"), "-b"], [node, vite, "build"]]
    return build, [node, vite, "preview", "--host", "127.0.0.1", "--port", "47319", "--strictPort"], ui


# --- Running ---------------------------------------------------------------


@contextlib.contextmanager
def _open_log(name: str, logs_dir: Path) -> Iterator[IO[str]]:
    """The job's log. A log held open by another program never stops the job."""
    logs_dir.mkdir(parents=True, exist_ok=True)
    path = logs_dir / f"{name}.log"
    with contextlib.suppress(OSError):
        if path.stat().st_size > MAX_LOG_BYTES:
            path.replace(path.with_suffix(".log.1"))
    try:
        log = path.open("a", encoding="utf-8")
    except OSError:
        log = (logs_dir / f"{name}.{os.getpid()}.log").open("a", encoding="utf-8")
    with log:
        yield log


def _note(log: IO[str], message: str) -> None:
    log.write(f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] {message}\n")
    log.flush()


_job_handle: int | None = None


def _own_job_object() -> int:
    """Put this process in a job object that dies with it, children included."""
    global _job_handle
    if _job_handle is not None:
        return _job_handle
    import ctypes
    from ctypes import wintypes

    class ExtendedLimits(ctypes.Structure):  # JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        _fields_ = [
            ("times", ctypes.c_int64 * 2),
            ("flags", wintypes.DWORD),
            ("working_set", ctypes.c_size_t * 2),
            ("active_processes", wintypes.DWORD),
            ("affinity", ctypes.c_size_t),
            ("priority", wintypes.DWORD * 2),
            ("io", ctypes.c_uint64 * 6),
            ("memory", ctypes.c_size_t * 4),
        ]

    kernel32 = _kernel32()
    handle = kernel32.CreateJobObjectW(None, None)
    limits = ExtendedLimits(flags=0x2000)  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not (
        handle
        and kernel32.SetInformationJobObject(handle, 9, ctypes.byref(limits), ctypes.sizeof(limits))
        and kernel32.AssignProcessToJobObject(handle, -1)
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    _job_handle = handle
    return handle


def _kernel32():
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel32.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
    return kernel32


def _execute(argv: Argv, log: IO[str], cwd: Path = REPO_ROOT, timeout: float | None = None) -> int:
    """Run one command without a window. When ``timeout`` passes, end this whole
    process tree, this process included, with ``TIME_LIMIT_EXIT_CODE``."""
    job = _own_job_object()
    try:
        process = subprocess.Popen(
            argv, cwd=cwd, env=child_environment(), stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    except OSError as error:
        _note(log, f"cannot start {argv[0]}: {error}")
        return NOT_STARTED_EXIT_CODE
    # Node has no sitecustomize, so the priority is set from here.
    use_full_speed(int(getattr(process, "_handle")))  # noqa: B009 - not in the type stubs
    try:
        return process.wait(timeout)
    except subprocess.TimeoutExpired:
        _note(log, "time limit reached, ending the job")
        _kernel32().TerminateJobObject(job, TIME_LIMIT_EXIT_CODE)
        raise


def run_job(
    name: str, steps: Sequence[Argv], limit_seconds: float, *, before: Sequence[Argv] = (), logs_dir: Path = LOGS_DIR
) -> int:
    """Run ``steps`` in order and return the first failure's exit code. A failing
    step does not stop the next ones; a failing ``before`` command does."""
    deadline = time.monotonic() + limit_seconds
    result = 0
    with _open_log(name, logs_dir) as log:
        _note(log, f"{name} started")
        for required, argv in [(True, argv) for argv in before] + [(False, argv) for argv in steps]:
            code = _execute(argv, log, timeout=max(deadline - time.monotonic(), 0))
            if code != 0:
                _note(log, f"exit code {code}: {subprocess.list2cmdline(argv)[:200]}")
                result = result or code
                if required:
                    break
        _note(log, f"{name} finished with exit code {result}")
    return result


def run_service(
    name: str,
    before: Sequence[Argv],
    server: Argv,
    *,
    cwd: Path = REPO_ROOT,
    logs_dir: Path = LOGS_DIR,
    execute: Callable[..., int] = _execute,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Keep a server running: restart it after a failure, stop after a clean exit."""
    delay = 5
    while True:
        started = time.monotonic()
        with _open_log(name, logs_dir) as log:
            _note(log, f"{name} starting")
            code = 0
            for argv in [*before, server]:
                code = execute(argv, log, cwd)
                if code != 0:
                    break
            _note(log, f"{name} ended with exit code {code}")
        if code == 0:
            return
        if time.monotonic() - started > _STABLE_SECONDS:
            delay = 5
        sleep(delay)
        delay = min(delay * 2, _MAX_RESTART_DELAY_SECONDS)


def run(name: str) -> int:
    if name in SERVICES:
        before, server, cwd = _service_commands(name)
        run_service(name, before, server, cwd=cwd)
        return 0
    job = JOBS[name]
    steps = [[python_exe(), "-m", *module] for module in job.modules]
    return run_job(name, steps, job.limit_minutes * 60, before=[_wait_for_db()])


# --- Registering -----------------------------------------------------------


def _trigger_xml(name: str, user: str) -> str:
    if name in SERVICES:
        return f"<LogonTrigger><UserId>{escape(user)}</UserId></LogonTrigger>"
    job = JOBS[name]
    repetition = ""
    if job.every:
        duration = f"<Duration>{job.during}</Duration>" if job.during else ""
        repetition = f"<Repetition><Interval>{job.every}</Interval>{duration}</Repetition>"
    start = f"<StartBoundary>2026-01-01T{job.start}:00</StartBoundary>"
    if job.every and not job.during:
        return f"<TimeTrigger>{repetition}{start}</TimeTrigger>"
    schedule = "<ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay>"
    if job.weekday:
        schedule = (
            f"<ScheduleByWeek><DaysOfWeek><{job.weekday} /></DaysOfWeek>"
            "<WeeksInterval>1</WeeksInterval></ScheduleByWeek>"
        )
    return f"<CalendarTrigger>{repetition}{start}{schedule}</CalendarTrigger>"


def build_task_xml(name: str, *, user: str, pythonw: Path) -> str:
    # The wrapper enforces the limit and logs it; Task Scheduler's own is a backstop.
    limit = "PT0S" if name in SERVICES else f"PT{JOBS[name].limit_minutes + 5}M"
    return f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Faro: {name} (ops/windows_tasks.py)</Description></RegistrationInfo>
  <Triggers>{_trigger_xml(name, user)}</Triggers>
  <Principals><Principal id="Author">
    <UserId>{escape(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel>
  </Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <Hidden>true</Hidden>
    <ExecutionTimeLimit>{limit}</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author"><Exec>
    <Command>{escape(str(pythonw))}</Command>
    <Arguments>-m ops.windows_tasks run {name}</Arguments>
    <WorkingDirectory>{escape(str(REPO_ROOT))}</WorkingDirectory>
  </Exec></Actions>
</Task>
"""


def register(*, dry_run: bool = False) -> None:
    user = f"{os.environ['USERDOMAIN']}\\{os.environ['USERNAME']}"
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    for name in (*JOBS, *SERVICES):
        xml = build_task_xml(name, user=user, pythonw=pythonw)
        if dry_run:
            print(xml)
            continue
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "task.xml"
            file.write_text(xml, encoding="utf-16")
            subprocess.run(["schtasks", "/Create", "/F", "/TN", TASK_FOLDER + name, "/XML", str(file)], check=True)


def unregister() -> None:
    """End and delete every Faro task; a task that is not registered is skipped."""
    for name in (*JOBS, *SERVICES):
        task = TASK_FOLDER + name
        if subprocess.run(["schtasks", "/Query", "/TN", task], capture_output=True).returncode != 0:
            continue
        subprocess.run(["schtasks", "/End", "/TN", task], capture_output=True)
        subprocess.run(["schtasks", "/Delete", "/F", "/TN", task], check=True)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Faro scheduled tasks on native Windows")
    commands = parser.add_subparsers(dest="command", required=True)
    register_parser = commands.add_parser("register", help="Create or refresh every task")
    register_parser.add_argument("--dry-run", action="store_true", help="Print the task definitions only")
    commands.add_parser("unregister", help="End and delete every task")
    run_parser = commands.add_parser("run", help="Run one job or service now (used by the tasks)")
    run_parser.add_argument("name", choices=(*JOBS, *SERVICES))
    args = parser.parse_args(argv)
    if os.name != "nt":
        parser.error("this command needs Windows; in Linux use ops/linux/install_systemd.sh")
    if args.command == "run":
        try:
            return run(args.name)
        except Exception:
            # pythonw has no stderr: without this the reason would be lost.
            with _open_log(args.name, LOGS_DIR) as log:
                _note(log, traceback.format_exc())
            return 1
    if args.command == "register":
        register(dry_run=args.dry_run)
    else:
        unregister()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
