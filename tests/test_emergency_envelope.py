from __future__ import annotations

import shutil
import subprocess
import uuid
from datetime import date
from pathlib import Path

import pytest

from collector.investment_repository import InvestmentRepository
from collector.local_repository import LocalPostgresRepository
from ops import emergency_envelope as envelope

TODAY = date(2026, 12, 23)
PASSPHRASE = "synthetic long passphrase"
EMPTY = {"accounts": [], "net_worth": None, "bills": [], "investment_accounts": [], "positions": []}


def test_page_escapes_what_the_user_typed_and_says_when_a_section_is_empty() -> None:
    page = envelope.render({**EMPTY, "accounts": [
        {"name": "<b>Nómina</b>", "account_type": "checking", "currency": "MXN"}]}, "Llamar a <Ana>", TODAY)
    assert "&lt;b&gt;Nómina&lt;/b&gt;" in page and "Llamar a &lt;Ana&gt;" in page
    assert page.count("Nada registrado en Faro.") == 5


def test_scenario_collects_accounts_positions_debts_and_bills(
    repository: LocalPostgresRepository, db_connection
) -> None:
    investments = InvestmentRepository(connection=db_connection)
    account = investments.upsert_account({"name": "Casa de prueba", "broker": "Broker X", "currency": "MXN"})
    investments.upsert_transaction({
        "client_id": str(uuid.uuid4()), "account_id": account["id"], "trade_date": TODAY, "kind": "buy",
        "symbol": "FUNO11", "instrument_type": "fibra", "quantity": 10, "amount_cents": 123_456, "currency": "MXN",
        "fx_rate_to_mxn": 1})
    repository.upsert_finance_net_worth_snapshot(snapshot_date=TODAY, notes=None, items=[
        {"label": "Tarjeta", "item_type": "credit_card", "is_asset": False, "amount_cents": 5005, "currency": "MXN",
         "fx_rate_to_base": 1, "amount_base_cents": 5005}])
    repository.upsert_finance_recurring_bill(
        {"name": "Internet", "amount_cents": 60_000, "currency": "MXN", "frequency": "monthly",
         "anchor_due_date": TODAY}, today=TODAY)

    page = envelope.render(envelope.collect(db_connection), "", TODAY)
    for text in ("Casa de prueba", "Broker X", "FUNO11", "$1,234.56 MXN", "Tarjeta", "$50.05 MXN", "Internet",
                 "cada mes"):
        assert text in page


@pytest.mark.skipif(shutil.which("gpg") is None, reason="gpg not installed")
def test_only_the_encrypted_file_and_the_instructions_are_left(tmp_path: Path) -> None:
    output, error = envelope.write_envelope("<p>dato secreto</p>", tmp_path, PASSPHRASE, TODAY, gpg="gpg")
    assert error is None and output is not None
    assert sorted(path.name for path in tmp_path.iterdir()) == ["COMO-ABRIR-EL-SOBRE.txt", output.name]
    assert b"secreto" not in output.read_bytes()
    assert output.name in (tmp_path / "COMO-ABRIR-EL-SOBRE.txt").read_text(encoding="utf-8")
    opened = subprocess.run(
        ["gpg", "--batch", "--pinentry-mode", "loopback", "--passphrase-fd", "0", "--decrypt", str(output)],
        input=PASSPHRASE.encode(), capture_output=True, check=True,
    ).stdout
    assert opened == b"<p>dato secreto</p>"


def test_passphrase_must_be_long_and_typed_twice_the_same() -> None:
    def typing(*answers: str):
        pending = iter(answers)
        return lambda _: next(pending)

    assert envelope.ask_passphrase(typing("corta")) is None
    assert envelope.ask_passphrase(typing(PASSPHRASE, "otra")) is None
    assert envelope.ask_passphrase(typing(PASSPHRASE, PASSPHRASE)) == PASSPHRASE


def test_first_run_leaves_a_notes_template_and_stops(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(envelope, "PRIVATE_DIR", tmp_path / "private")
    assert envelope.main([]) == 1
    assert "No pongas contraseñas" in (tmp_path / "private" / envelope.NOTES_FILE).read_text(encoding="utf-8")
