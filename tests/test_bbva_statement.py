"""BBVA nomina statement parser: synthetic words only (invented merchants and amounts)."""

from __future__ import annotations

from dataclasses import replace
from datetime import date

import pytest

from brain.finance.statements.bbva_nomina import (
    ParsedStatement,
    Word,
    movement_client_id,
    parse_statement,
    validate_statement,
)
from ops.import_bank_statement import check_continuity


def money(cents: int) -> str:
    return f"{cents // 100:,}.{cents % 100:02d}"


def _row(top: float, *items: tuple[float, str]) -> list[Word]:
    """items: (x0, text), or (-x1, text) to right-align the word on x1."""
    return [Word(x if x >= 0 else -x - 5 * len(t), x + 5 * len(t) if x >= 0 else -x, top, t) for x, t in items]


def statement_pages(rows, *, opening=100_000, counts=None, totals=None, closing=None, month=2):
    """rows: (op, liq, description, kind, cents, mask|None). Cargo x1=417, abono x1=464."""
    charge = sum(r[4] for r in rows if r[3] == "expense")
    deposit = sum(r[4] for r in rows if r[3] == "income")
    n_charge, n_dep = (sum(r[3] == k for r in rows) for k in ("expense", "income"))
    counts = counts or (n_dep, n_charge)
    totals = totals or (deposit, charge)
    closing = opening + deposit - charge if closing is None else closing
    lines = [
        _row(48, (319, "Periodo"), (481, "DEL"), (499, f"01/{month:02d}/2026"), (542, "AL"),
             (555, f"28/{month:02d}/2026")),
        _row(259, (11, "Saldo"), (-296, "1.00"), (308, "Saldo"), (334, "Anterior"), (-582, money(opening))),
        _row(273, (308, "Depósitos"), (352, "/"), (358, "Abonos"), (-476, str(counts[0])), (-582, money(totals[0]))),
        _row(288, (309, "Retiros"), (340, "/"), (345, "Cargos"), (-476, str(counts[1])), (-582, money(totals[1]))),
        _row(302, (308, "Saldo"), (334, "Final"), (-582, money(closing))),
        _row(486, (9, "Detalle"), (47, "de"), (62, "Movimientos"), (130, "Realizados")),
        _row(526, (321, "REFERENCIA"), (-417, "CARGOS"), (-464, "ABONOS"), (-520, "OPERACION"), (-594, "LIQUIDACION")),
    ]
    top = 542.0
    for op, liq, desc, kind, amount, mask in rows:
        lines.append(_row(top, (16, op), (61, liq), (107, desc), (-(417 if kind == "expense" else 464), money(amount)),
                          (-513, "9,999.99")))
        ref = [(319, "Referencia"), (367, f"******{mask}")] if mask else []
        lines.append(_row(top + 11, (106, "RFC:"), (130, "AUT:"), *ref))
        top += 22
    lines.append(_row(top + 20, (34, "Total"), (49, "de"), (117, "Movimientos")))
    return [[], [w for line in lines for w in line]]


ROWS = [("03/FEB", "01/FEB", "TIENDA UNO", "expense", 30_000, "1111"),
        ("04/FEB", "04/FEB", "NOMINA FALSA", "income", 50_000, None),
        ("05/FEB", "04/FEB", "CAFE DOS", "expense", 12_345, "2222")]


def test_amount_column_decides_kind_and_detail_carries_card_mask() -> None:
    movements = parse_statement(statement_pages(ROWS)).movements
    assert [(m.kind, m.amount_cents, m.card_last4) for m in movements] == [
        ("expense", 30_000, "1111"), ("income", 50_000, None), ("expense", 12_345, "2222")]
    assert movements[0].description == "TIENDA UNO" and "RFC:" in movements[0].detail
    assert movements[0].settlement_date == date(2026, 2, 1)


def test_summary_is_parsed_in_cents() -> None:
    s = parse_statement(statement_pages(ROWS)).summary
    assert (s.opening_cents, s.deposits_count, s.deposits_cents, s.withdrawals_count, s.withdrawals_cents,
            s.closing_cents, s.period_start, s.period_end) == (
        100_000, 1, 50_000, 2, 42_345, 107_655, date(2026, 2, 1), date(2026, 2, 28))
    assert validate_statement(parse_statement(statement_pages(ROWS))) == []


@pytest.mark.parametrize("kwargs, needle", [
    ({"counts": (1, 3)}, "withdrawals count"), ({"totals": (50_000, 1)}, "withdrawals total"),
    ({"closing": 1}, "balance")])
def test_validation_refuses_mismatches(kwargs: dict, needle: str) -> None:
    problems = validate_statement(parse_statement(statement_pages(ROWS, **kwargs)))
    assert any(needle in p for p in problems)


def test_fingerprint_is_stable_and_keeps_identical_same_day_rows_apart() -> None:
    twin = ("03/FEB", "01/FEB", "TIENDA UNO", "expense", 30_000, "1111")
    a, b = parse_statement(statement_pages([twin, twin])).movements
    assert (a.ordinal, b.ordinal) == (0, 1)
    assert movement_client_id("acc", a) != movement_client_id("acc", b)
    assert movement_client_id("acc", a) == movement_client_id("acc", replace(a, detail="other"))
    assert movement_client_id("acc", a) != movement_client_id("other", a)


def test_continuity_gap_is_reported() -> None:
    jan = parse_statement(statement_pages(ROWS, opening=0, month=1))
    feb = parse_statement(statement_pages(ROWS, opening=jan.summary.closing_cents))
    assert check_continuity([jan, feb]) == []
    broken = ParsedStatement(replace(feb.summary, opening_cents=1), feb.movements)
    assert len(check_continuity([jan, broken])) == 1
