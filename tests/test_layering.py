"""Import direction between packages: ops and api on top, brain and collector below."""

from __future__ import annotations

import ast
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]

# Pure brain modules (no database, no files) that repositories may use for shared rules.
PURE_BRAIN = ("brain.finance", "brain.signals")


def _imports(package: str) -> set[tuple[str, str]]:
    found = set()
    for path in (ROOT / package).rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.ImportFrom) and node.module:
                found.add((path.relative_to(ROOT).as_posix(), node.module))
            elif isinstance(node, ast.Import):
                found.update((path.relative_to(ROOT).as_posix(), alias.name) for alias in node.names)
    return found


@pytest.mark.parametrize(
    ("package", "forbidden"),
    [("api", ("ops",)), ("ops", ("api",)), ("brain", ("api", "ops")), ("collector", ("api", "ops", "brain"))],
)
def test_packages_only_import_downwards(package: str, forbidden: tuple[str, ...]) -> None:
    offenders = sorted(
        (path, module)
        for path, module in _imports(package)
        if module.split(".")[0] in forbidden and not module.startswith(PURE_BRAIN)
    )
    assert offenders == []


def test_brain_modules_used_by_repositories_stay_pure() -> None:
    offenders = [
        (path, module)
        for path, module in _imports("brain")
        if path.startswith(("brain/finance/", "brain/signals.py")) and module.split(".")[0] in ("collector", "psycopg")
    ]
    assert offenders == []
