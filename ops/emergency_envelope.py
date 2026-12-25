"""Emergency envelope: what the user's family would need to find, in one encrypted page.

Lists accounts, investments, debts, bills and goals, plus the notes the user
writes in ``private/notas-emergencia.md`` (whom to call, where the papers are).
It never contains passwords, and account numbers only if the user wrote them.

    python -m ops.emergency_envelope                  # writes private/sobre-emergencia-<date>.html.gpg
    python -m ops.emergency_envelope --dest D:/Sobre

The passphrase is asked for on screen, never stored or logged, and should differ
from the backup's: this file is meant to be opened by someone else. The page is
only ever written unencrypted to a temporary folder, which is deleted. Nothing
is sent anywhere. Read-only on the database.
"""

from __future__ import annotations

import argparse
import getpass
import subprocess
import sys
import tempfile
from collections.abc import Callable, Mapping, Sequence
from datetime import date
from html import escape
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv

from brain.investments.ledger import LedgerError, compute_ledger
from collector.investment_repository import InvestmentRepository
from collector.local_repository import LocalPostgresRepository
from db.migrate import resolve_dsn
from ops.backup_db import Runner, encrypt_file, find_tool

PRIVATE_DIR = Path(__file__).resolve().parents[1] / "private"
NOTES_FILE = "notas-emergencia.md"
MIN_PASSPHRASE = 12

NOTES_TEMPLATE = """\
Escribe aquí lo que tu familia necesitaría saber. No pongas contraseñas ni NIP.

A quién llamar primero:
Contador:
Seguros (compañía y número de póliza):
Beneficiarios registrados en cada cuenta:
Testamento y papeles importantes, dónde están:
Dónde está el gestor de contraseñas y quién puede abrirlo:
"""
FREQUENCIES = {
    "weekly": "cada semana", "biweekly": "cada quincena", "monthly": "cada mes", "bimonthly": "cada dos meses",
    "quarterly": "cada trimestre", "semiannual": "cada semestre", "annual": "cada año",
}
HOW_TO_OPEN = """\
SOBRE DE EMERGENCIA DE FARO

El archivo {name} está cifrado. Para abrirlo:

1. Instala un programa compatible con GnuPG (en Windows, Gpg4win: https://www.gpg4win.org).
2. Abre el archivo con ese programa y escribe la frase secreta que te dieron.
   También puedes usar la terminal: gpg --output sobre.html --decrypt {name}
3. Abre sobre.html en cualquier navegador. No necesita internet.
"""


def _money(cents: int, currency: str) -> str:
    return f"${cents // 100:,}.{cents % 100:02d} {currency.strip()}"


def _table(title: str, headers: Sequence[str], rows: Sequence[Sequence[str]]) -> str:
    if not rows:
        return f"<h2>{escape(title)}</h2><p>Nada registrado en Faro.</p>"
    head = "".join(f"<th>{escape(text)}</th>" for text in headers)
    body = "".join("<tr>" + "".join(f"<td>{escape(cell)}</td>" for cell in row) + "</tr>" for row in rows)
    return f"<h2>{escape(title)}</h2><table><tr>{head}</tr>{body}</table>"


def render(data: Mapping[str, Any], notes: str, today: date) -> str:
    """The whole page. Everything that comes from the database is escaped."""
    snapshot = data["net_worth"]
    items = snapshot["items"] if snapshot else []
    worth = f" (al {snapshot['snapshot_date']})" if snapshot else ""

    def worth_rows(is_asset: bool) -> list[tuple[str, str]]:
        return [(row["label"], _money(row["amount_cents"], row["currency"])) for row in items
                if row["is_asset"] is is_asset]

    sections = [
        "<h2>Notas</h2><pre>" + escape(notes.strip()) + "</pre>",
        _table("Cuentas", ("Nombre", "Tipo", "Moneda"),
               [(row["name"], row["account_type"], row["currency"].strip()) for row in data["accounts"]]),
        _table("Cuentas de inversión", ("Nombre", "Institución"),
               [(row["name"], row["broker"] or "Sin registrar") for row in data["investment_accounts"]]),
        _table("Inversiones (a su costo, no a su valor de hoy)", ("Emisora", "Títulos", "Cuenta", "Costo"),
               [(row["symbol"], row["quantity"], row["account_name"], _money(row["cost_basis_mxn_cents"], "MXN"))
                for row in data["positions"]]),
        _table(f"Lo que tengo{worth}", ("Concepto", "Monto"), worth_rows(True)),
        _table(f"Lo que debo{worth}", ("Concepto", "Monto"), worth_rows(False)),
        _table("Pagos fijos", ("Concepto", "Monto", "Frecuencia", "Próximo pago"),
               [(row["name"], _money(row["amount_cents"], row["currency"]), FREQUENCIES[row["frequency"]],
                 str(row["next_due_date"] or "Sin fecha")) for row in data["bills"]]),
    ]
    return (
        '<!DOCTYPE html><html lang="es-MX"><head><meta charset="utf-8"><title>Sobre de emergencia</title>'
        "<style>body{font:16px/1.5 sans-serif;max-width:50rem;margin:2rem auto;padding:0 1rem}"
        "table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:.4rem;text-align:left}"
        "pre{white-space:pre-wrap;font:inherit}</style></head><body><h1>Sobre de emergencia</h1>"
        f"<p>Preparado con Faro el {today.isoformat()}. Es un resumen de lo registrado ese día: confirma cada dato con "
        "la institución. No incluye contraseñas.</p>" + "".join(sections) + "</body></html>"
    )


def collect(connection: psycopg.Connection) -> dict[str, Any]:
    repository = LocalPostgresRepository(connection=connection)
    snapshots = repository.get_finance_net_worth_snapshots(limit=1)
    data: dict[str, Any] = {
        "accounts": repository.get_finance_accounts(),
        "net_worth": snapshots[0] if snapshots else None,
        "bills": repository.get_finance_recurring_bills(),
        "investment_accounts": [],
        "positions": [],
    }
    investments = InvestmentRepository(connection=connection)
    if investments.tables_exist():
        data["investment_accounts"] = investments.get_accounts()
        names = {str(row["id"]): row["name"] for row in data["investment_accounts"]}
        data["positions"] = [
            {**row, "account_name": names.get(str(row["account_id"]), "")}
            for row in compute_ledger(investments.get_transactions()).positions
        ]
    return data


def write_envelope(
    page: str, dest: Path, passphrase: str, today: date, *, gpg: str, runner: Runner = subprocess.run
) -> tuple[Path | None, str | None]:
    """(encrypted file, None) or (None, error). Leaves the opening instructions beside it."""
    dest.mkdir(parents=True, exist_ok=True)
    output = dest / f"sobre-emergencia-{today.isoformat()}.html.gpg"
    with tempfile.TemporaryDirectory(prefix="faro-sobre-") as staging:
        plain = Path(staging) / "sobre.html"
        plain.write_text(page, encoding="utf-8")
        error = encrypt_file(plain, output, passphrase, gpg, runner)
    if error is not None:
        return None, error
    (dest / "COMO-ABRIR-EL-SOBRE.txt").write_text(HOW_TO_OPEN.format(name=output.name), encoding="utf-8")
    return output, None


def ask_passphrase(ask: Callable[[str], str] = getpass.getpass) -> str | None:
    passphrase = ask("Frase secreta para el sobre: ")
    if len(passphrase) < MIN_PASSPHRASE:
        print(f"La frase secreta necesita al menos {MIN_PASSPHRASE} caracteres.")
        return None
    if ask("Escríbela otra vez: ") != passphrase:
        print("Las dos frases no coinciden.")
        return None
    return passphrase


def main(argv: Sequence[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Sobre de emergencia cifrado para tu familia")
    parser.add_argument("--dest", type=Path, default=PRIVATE_DIR, help="Carpeta del sobre (default: private/)")
    args = parser.parse_args(argv)

    notes = PRIVATE_DIR / NOTES_FILE
    if not notes.exists():
        notes.parent.mkdir(exist_ok=True)
        notes.write_text(NOTES_TEMPLATE, encoding="utf-8")
        print(f"Creé {notes}. Complétalo y vuelve a ejecutar este comando.")
        return 1
    try:
        with psycopg.connect(resolve_dsn()) as connection:
            connection.read_only = True
            data = collect(connection)
    except (RuntimeError, psycopg.Error, LedgerError) as error:
        # Only the error type: a connection error message can echo the DSN.
        print(f"No se pudieron leer los datos: {type(error).__name__}")
        return 1
    passphrase = ask_passphrase()
    if passphrase is None:
        return 1
    today = date.today()
    page = render(data, notes.read_text(encoding="utf-8"), today)
    output, failure = write_envelope(page, args.dest, passphrase, today, gpg=find_tool("gpg", "Git/usr/bin/gpg.exe"))
    if output is None:
        print(f"No se pudo cifrar el sobre: {failure}")
        return 1
    print(f"Sobre listo: {output}\nEntrega la frase secreta por separado, nunca junto al archivo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
