"""On-demand local AI through Ollama: nothing leaves this computer.

Runs only when the user presses a button. Before starting it checks that the
model fits in the memory that is free right now, and when it ends (also after
an error or a cancel) it unloads the model, stops Ollama if Faro started it, and
checks that the model is really gone.

The address is fixed to 127.0.0.1 and proxies are ignored on purpose: callers
send private finances through here.
"""

from __future__ import annotations

import atexit
import contextlib
import ctypes
import json
import logging
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.request
from collections.abc import Callable, Iterator
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

ADDRESS = "127.0.0.1:11434"
DEFAULT_MODEL = "gemma4:12b-it-qat"
# Measured on 2026-12-24 while classifying: 6.6 GB of graphics memory + 3.8 GB of RAM.
MODEL_GB = 10.5
RAM_RESERVE_GB = 2.0  # left free for the programs the user has open
VRAM_RESERVE_GB = 0.5
MAX_GPU_BUSY_PCT = 50
CONTEXT_TOKENS = 8192
REQUEST_TIMEOUT_SECONDS = 240.0
# If Faro dies half way, Ollama drops the model by itself after this time.
KEEP_ALIVE = "2m"

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class LocalAiError(RuntimeError):
    """The local model failed or answered something unusable."""


class LocalAiBusy(LocalAiError):
    """Another local AI task is running."""


class LocalAiUnavailable(LocalAiError):
    """The computer cannot run the model now; ``reasons`` is ready to show."""

    def __init__(self, reasons: list[str]) -> None:
        super().__init__(" ".join(reasons))
        self.reasons = reasons


@dataclass(frozen=True)
class Resources:
    free_ram_gb: float
    free_vram_gb: float | None = None  # None: no NVIDIA card found
    gpu_busy_pct: int | None = None


def model_name() -> str:
    return os.environ.get("FARO_LOCAL_AI_MODEL", "").strip() or DEFAULT_MODEL


def _hidden() -> dict[str, Any]:
    return {"creationflags": subprocess.CREATE_NO_WINDOW} if sys.platform == "win32" else {}


def _free_ram_gb() -> float:
    if sys.platform == "win32":

        class MemoryStatus(ctypes.Structure):
            _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
                (name, ctypes.c_ulonglong)
                for name in ("total", "free", "total_page", "free_page", "total_virtual", "free_virtual", "extended")
            ]

        status = MemoryStatus()
        status.length = ctypes.sizeof(MemoryStatus)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        # Windows refuses new memory when the commit limit is reached, even with free RAM.
        return min(status.free, status.free_page) / 1e9
    for line in Path("/proc/meminfo").read_text(encoding="ascii").splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) * 1024 / 1e9
    return 0.0


def read_resources() -> Resources:
    vram = busy = None
    with contextlib.suppress(OSError, ValueError, subprocess.SubprocessError):
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.free,utilization.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, check=True, **_hidden(),
        ).stdout
        free_mib, busy_pct = out.splitlines()[0].split(",")
        vram, busy = int(free_mib) * 1024**2 / 1e9, int(busy_pct)
    return Resources(round(_free_ram_gb(), 1), None if vram is None else round(vram, 1), busy)


def missing_resources(resources: Resources) -> list[str]:
    """Why the model should not start now; an empty list means it can."""
    reasons = []
    usable = max(0.0, resources.free_ram_gb - RAM_RESERVE_GB) + max(
        0.0, (resources.free_vram_gb or 0.0) - VRAM_RESERVE_GB
    )
    if usable < MODEL_GB:
        reasons.append(
            f"Falta memoria libre: el modelo ocupa {MODEL_GB:.1f} GB y ahora puede usar {usable:.1f} GB. "
            "Cierra algunos programas e inténtalo de nuevo."
        )
    if (resources.gpu_busy_pct or 0) > MAX_GPU_BUSY_PCT:
        reasons.append(f"Otro programa está usando la tarjeta gráfica ({resources.gpu_busy_pct} %).")
    return reasons


def find_ollama() -> str | None:
    found = shutil.which("ollama")
    if found:
        return found
    default = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe"
    return str(default) if default.is_file() else None


def model_installed(model: str) -> bool:
    """Read from disk: asking ``ollama list`` would open the Ollama app."""
    root = Path(os.environ.get("OLLAMA_MODELS") or Path.home() / ".ollama" / "models")
    name, _, tag = model.partition(":")
    owner = name if "/" in name else f"library/{name}"
    return (root / "manifests" / "registry.ollama.ai" / owner / (tag or "latest")).is_file()


def readiness() -> dict[str, Any]:
    """What the screen shows before the button is pressed."""
    model = model_name()
    resources = read_resources()
    if find_ollama() is None:
        reasons = ["Ollama no está instalado en esta computadora."]
    elif not model_installed(model):
        reasons = [f"Falta descargar el modelo {model} en Ollama."]
    else:
        reasons = missing_resources(resources)
    return {"ready": not reasons, "reasons": reasons, "model": model, "resources": asdict(resources)}


def _request(path: str, body: dict[str, Any] | None = None, timeout: float = 5.0) -> dict[str, Any]:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(f"http://{ADDRESS}{path}", data, {"Content-Type": "application/json"})
    with _opener.open(request, timeout=timeout) as response:
        return json.load(response)


def _server_running() -> bool:
    try:
        _request("/api/version")
    except OSError:
        return False
    return True


def _loaded_models() -> set[str]:
    """Models in memory; none when the server is not running."""
    try:
        return {item["name"] for item in _request("/api/ps").get("models") or []}
    except OSError:
        return set()


def _wait_until(condition: Callable[[], bool], seconds: float) -> bool:
    deadline = time.monotonic() + seconds
    while not condition():
        if time.monotonic() >= deadline:
            return False
        time.sleep(0.3)
    return True


def _start_server() -> subprocess.Popen[bytes]:
    executable = find_ollama()
    if executable is None:
        raise LocalAiUnavailable(["Ollama no está instalado en esta computadora."])
    options: dict[str, Any] = _hidden() if sys.platform == "win32" else {"start_new_session": True}
    return subprocess.Popen(
        [executable, "serve"],
        env={**os.environ, "OLLAMA_HOST": ADDRESS},
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **options,
    )


def _stop_server(server: subprocess.Popen[bytes]) -> None:
    """Stop the server Faro started, with the child process that holds the model."""
    if server.poll() is None:
        with contextlib.suppress(OSError, subprocess.SubprocessError):
            if sys.platform == "win32":
                subprocess.run(
                    ["taskkill", "/PID", str(server.pid), "/T", "/F"],
                    capture_output=True, timeout=15, check=False, **_hidden(),
                )
            else:
                os.killpg(server.pid, signal.SIGTERM)
    with contextlib.suppress(subprocess.TimeoutExpired):
        server.wait(timeout=15)


class LocalModel:
    """One loaded model; use it inside ``local_model()``."""

    def __init__(self, model: str) -> None:
        self.model = model
        self.released: bool | None = None

    def ask_json(self, prompt: str, schema: dict[str, Any], *, max_tokens: int = 1500) -> dict[str, Any]:
        body = {
            "model": self.model,
            "messages": [{"role": "user", "content": prompt}],
            "format": schema,
            "think": False,
            "stream": False,
            "keep_alive": KEEP_ALIVE,
            "options": {"temperature": 0, "num_ctx": CONTEXT_TOKENS, "num_predict": max_tokens},
        }
        try:
            answer = json.loads(_request("/api/chat", body, REQUEST_TIMEOUT_SECONDS)["message"]["content"])
        except (OSError, ValueError, KeyError) as exc:
            raise LocalAiError("La IA local no contestó correctamente.") from exc
        if not isinstance(answer, dict):
            raise LocalAiError("La IA local contestó con un formato inesperado.")
        return answer


@contextlib.contextmanager
def local_model(model: LocalModel) -> Iterator[LocalModel]:
    """Start what is missing, lend the model, and give everything back at the end."""
    server = None if _server_running() else _start_server()
    if server is not None:
        atexit.register(_stop_server, server)
    in_use_before = _loaded_models()
    try:
        if server is not None and not _wait_until(_server_running, 30):
            raise LocalAiError("Ollama no arrancó a tiempo.")
        yield model
    finally:
        # A model the user already had loaded is theirs: it stays.
        if model.model not in in_use_before:
            with contextlib.suppress(OSError, ValueError):
                _request("/api/generate", {"model": model.model, "keep_alive": 0}, 30)
        if server is not None:
            _stop_server(server)
            atexit.unregister(_stop_server)
            model.released = _wait_until(lambda: not _server_running(), 10)
        else:
            model.released = model.model in in_use_before or _wait_until(
                lambda: model.model not in _loaded_models(), 15
            )


@dataclass
class Job:
    kind: str
    context: dict[str, Any]
    status: str = "running"  # running | done | canceled | failed
    done: int = 0
    total: int = 0
    result: Any = None
    error: str | None = None
    released: bool | None = None
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    finished_at: datetime | None = None


class JobRunner:
    """At most one local AI task at a time. The last result lives only in memory."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cancel = threading.Event()
        self._thread: threading.Thread | None = None
        self.job: Job | None = None

    def start(self, kind: str, context: dict[str, Any], work: Callable[[LocalModel, Job], Iterator[Any]]) -> Job:
        """Run ``work`` in the background. It yields its partial result after each
        batch, which is when a cancel takes effect."""
        with self._lock:
            if self.job is not None and self.job.status == "running":
                raise LocalAiBusy("Ya hay una tarea de IA local en curso.")
            state = readiness()
            if not state["ready"]:
                raise LocalAiUnavailable(state["reasons"])
            self._cancel.clear()
            job = self.job = Job(kind, context)
            self._thread = threading.Thread(target=self._run, args=(job, work), name="local-ai", daemon=True)
            self._thread.start()
            return job

    def cancel(self, kind: str) -> None:
        """Stop the running task, unless it was started from another screen."""
        with self._lock:
            if self.job is not None and self.job.kind == kind:
                self._cancel.set()

    def wait(self, timeout: float) -> None:
        if self._thread is not None:
            self._thread.join(timeout)

    def _run(self, job: Job, work: Callable[[LocalModel, Job], Iterator[Any]]) -> None:
        status, model = "done", LocalModel(model_name())
        try:
            with local_model(model):
                for partial in work(model, job):
                    job.result = partial
                    if self._cancel.is_set():
                        status = "canceled"
                        break
        except LocalAiError as exc:
            status, job.error = "failed", str(exc)
        except Exception:
            # Only the type: a message could carry private data into the log.
            logger.error("Local AI task %s failed: %s", job.kind, sys.exc_info()[0])
            status, job.error = "failed", "La tarea de IA local falló."
        # Published last: while it frees memory the task still counts as running.
        job.released = model.released
        job.finished_at = datetime.now(UTC)
        job.status = status


RUNNER = JobRunner()
