"""BBVA "TARJETA NOMINA BASICA" monthly statement parser.

Input is pages of positioned words, so tests feed synthetic words and only
``read_pdf_words`` touches a PDF. The statement does not mark a movement as a
charge or a deposit: the amount's column does, so the column x ranges come from
the table header. Money is integer cents, never float.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Literal, NamedTuple

MONTHS = {m: i for i, m in enumerate("ENE FEB MAR ABR MAY JUN JUL AGO SEP OCT NOV DIC".split(), 1)}
_AMOUNT = re.compile(r"^-?\d{1,3}(,\d{3})*\.\d{2}$")
_DAY_MON = re.compile(r"^(\d{2})/([A-Z]{3})$")
_DMY = re.compile(r"^\d{2}/\d{2}/\d{4}$")
_MASK = re.compile(r"\*{6}(\d{4})")
_LINE_TOLERANCE = 3.0
_DETAIL_TOP_MIN = 130.0  # continuation pages repeat a header above this line
_DETAIL_X_MIN = 100.0  # description/detail column; footers start further left
_SUMMARY_X_MIN = 300.0
_NAMESPACE = uuid.UUID("5d0b6c0e-8b0f-4a43-9a53-0f7a1d2c9e11")


class Word(NamedTuple):
    x0: float
    x1: float
    top: float
    text: str


class StatementParseError(ValueError):
    pass


@dataclass(frozen=True)
class StatementSummary:
    period_start: date
    period_end: date
    opening_cents: int
    deposits_count: int
    deposits_cents: int
    withdrawals_count: int
    withdrawals_cents: int
    closing_cents: int


@dataclass(frozen=True)
class StatementMovement:
    operation_date: date
    settlement_date: date
    description: str
    kind: Literal["income", "expense"]
    amount_cents: int
    card_last4: str | None
    detail: str
    ordinal: int = 0


@dataclass(frozen=True)
class ParsedStatement:
    summary: StatementSummary
    movements: list[StatementMovement]


def cents(text: str) -> int:
    if not _AMOUNT.match(text):
        raise StatementParseError("not a money amount")
    return int((Decimal(text.replace(",", "")) * 100).to_integral_value())


def _lines(words: list[Word]) -> list[list[Word]]:
    lines: list[list[Word]] = []
    for word in sorted(words, key=lambda w: (w.top, w.x0)):
        if lines and abs(word.top - lines[-1][0].top) <= _LINE_TOLERANCE:
            lines[-1].append(word)
        else:
            lines.append([word])
    return [sorted(line, key=lambda w: w.x0) for line in lines]


def _text(line: list[Word]) -> str:
    return " ".join(w.text for w in line)


def _parse_summary(lines: list[list[Word]]) -> StatementSummary:
    period: list[date] = []
    values: dict[str, list[str]] = {}
    for line in lines:
        text = _text(line)
        if "Periodo" in text and not period:
            found = [w.text for w in line if _DMY.match(w.text)]
            period = [date(int(t[6:]), int(t[3:5]), int(t[:2])) for t in found[:2]]
        right = [w.text for w in line if w.x0 >= _SUMMARY_X_MIN]
        label = " ".join(t for t in right if not _AMOUNT.match(t) and not t.isdigit())
        for key, prefix in (("open", "Saldo Anterior"), ("dep", "Depósitos"), ("wd", "Retiros"),
                            ("close", "Saldo Final")):
            if label.startswith(prefix) and key not in values:
                values[key] = [t for t in right if _AMOUNT.match(t) or t.isdigit()]
    if len(period) != 2 or set(values) != {"open", "dep", "wd", "close"}:
        raise StatementParseError("statement summary block not found")
    try:
        return StatementSummary(
            period[0], period[1], cents(values["open"][0]),
            int(values["dep"][0]), cents(values["dep"][1]),
            int(values["wd"][0]), cents(values["wd"][1]), cents(values["close"][0]),
        )
    except (IndexError, ValueError) as exc:
        raise StatementParseError("statement summary block incomplete") from exc


def _resolve(day_mon: str, period_end: date) -> date:
    match = _DAY_MON.match(day_mon)
    if not match or match.group(2) not in MONTHS:
        raise StatementParseError("bad movement date")
    candidate = date(period_end.year, MONTHS[match.group(2)], int(match.group(1)))
    return candidate.replace(year=candidate.year - 1) if candidate > period_end else candidate


def _is_date_line(line: list[Word]) -> bool:
    return len(line) >= 2 and all(w.x0 < _DETAIL_X_MIN and _DAY_MON.match(w.text) for w in line[:2])


def _parse_movements(pages: list[list[Word]], period_end: date) -> list[StatementMovement]:
    bounds: tuple[float, float, float] | None = None
    blocks: list[list[list[Word]]] = []
    in_detail = done = False
    for page in pages:
        for line in _lines(page):
            text = _text(line)
            if done:
                break
            if "Detalle de Movimientos" in text:
                in_detail = True
            elif in_detail and bounds is None and "CARGOS" in text and "ABONOS" in text:
                x1 = {w.text: w.x1 for w in line}
                try:
                    c, a, o, q = x1["CARGOS"], x1["ABONOS"], x1["OPERACION"], x1["LIQUIDACION"]
                except KeyError as exc:
                    raise StatementParseError("movement table header incomplete") from exc
                bounds = ((c + a) / 2, (a + o) / 2, (o + q) / 2)
            elif in_detail and bounds is not None:
                if text.startswith("Total de Movimientos"):
                    done = True
                elif _is_date_line(line):
                    blocks.append([line])
                elif blocks and line[0].top >= _DETAIL_TOP_MIN and line[0].x0 >= _DETAIL_X_MIN:
                    blocks[-1].append(line)
    if bounds is None:
        raise StatementParseError("movement table not found")
    return _number([_movement(block, bounds[0], bounds[1], period_end) for block in blocks])


def _movement(block: list[list[Word]], cargo_abono: float, abono_saldo: float, period_end: date) -> StatementMovement:
    first = block[0]
    charge = deposit = None
    for line in block:
        for word in line:
            if word.x1 >= 380 and _AMOUNT.match(word.text):
                if word.x1 < cargo_abono:
                    charge = cents(word.text)
                elif word.x1 < abono_saldo:
                    deposit = cents(word.text)
    if (charge is None) == (deposit is None):
        raise StatementParseError("movement without exactly one charge or deposit amount")
    description = " ".join(w.text for w in first[2:] if not (w.x1 >= 380 and _AMOUNT.match(w.text)))
    detail = " ".join(_text(line) for line in block[1:])
    mask = _MASK.search(detail)
    return StatementMovement(
        _resolve(first[0].text, period_end), _resolve(first[1].text, period_end), description,
        "expense" if charge is not None else "income", charge if charge is not None else deposit or 0,
        mask.group(1) if mask else None, detail,
    )


def _number(movements: list[StatementMovement]) -> list[StatementMovement]:
    seen: dict[tuple[object, ...], int] = {}
    numbered = []
    for m in movements:
        key = (m.operation_date, m.settlement_date, m.description, m.amount_cents, m.kind)
        seen[key] = seen.get(key, -1) + 1
        numbered.append(replace(m, ordinal=seen[key]))
    return numbered


def parse_statement(pages: list[list[Word]]) -> ParsedStatement:
    summary = _parse_summary([line for page in pages for line in _lines(page)])
    return ParsedStatement(summary, _parse_movements(pages, summary.period_end))


def validate_statement(statement: ParsedStatement) -> list[str]:
    """Problems that make the statement unsafe to import (empty when it is sound)."""
    s, problems = statement.summary, []
    by_kind = {k: [m.amount_cents for m in statement.movements if m.kind == k] for k in ("income", "expense")}
    for label, kind, count, total in (("deposits", "income", s.deposits_count, s.deposits_cents),
                                      ("withdrawals", "expense", s.withdrawals_count, s.withdrawals_cents)):
        if len(by_kind[kind]) != count:
            problems.append(f"{label} count: parsed {len(by_kind[kind])}, statement says {count}")
        if sum(by_kind[kind]) != total:
            problems.append(f"{label} total: parsed {sum(by_kind[kind])} cents, statement says {total}")
    if s.opening_cents + s.deposits_cents - s.withdrawals_cents != s.closing_cents:
        problems.append("balance: opening + deposits - withdrawals does not equal the closing balance")
    return problems


def movement_client_id(account_id: str, m: StatementMovement) -> str:
    """Deterministic per-row key: re-importing a file maps every row to the same id,
    and identical same-day purchases stay apart through their ordinal."""
    key = "|".join(str(p) for p in (account_id, m.operation_date, m.settlement_date, m.description,
                                    m.amount_cents, m.kind, m.ordinal))
    return str(uuid.uuid5(_NAMESPACE, key))


def read_pdf_words(path: Path) -> list[list[Word]]:
    import pdfplumber

    with pdfplumber.open(path) as pdf:
        return [[Word(w["x0"], w["x1"], w["top"], w["text"]) for w in page.extract_words()] for page in pdf.pages]
