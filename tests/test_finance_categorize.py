"""Pure merchant normalization and rule matching."""

from __future__ import annotations

from brain.finance.categorize import match_category, normalize_merchant


def _rule(pattern: str, category: str, kind: str | None = None, priority: int = 100) -> dict:
    return {"pattern": pattern, "category_id": category, "kind": kind, "priority": priority}


def test_normalize_strips_accents_digits_and_spacing() -> None:
    assert normalize_merchant("  Pensión  *123 Café\tdel   Centro 45 ") == "PENSION CAFE DEL CENTRO"
    assert normalize_merchant(None) == ""


def test_match_is_a_case_insensitive_substring_of_the_normalized_merchant() -> None:
    rules = [_rule("COSTCO", "food")]
    assert match_category("Compra costco wholesale 0045", "expense", rules) == "food"
    assert match_category("Panadería", "expense", rules) is None


def test_lower_priority_number_wins_then_longer_pattern() -> None:
    rules = [_rule("WAL", "a"), _rule("WAL MART", "b"), _rule("WAL MART SUPER", "c", priority=10)]
    assert match_category("WAL MART SUPER 22", "expense", rules) == "c"
    assert match_category("WAL MART 22", "expense", rules[:2]) == "b"


def test_kind_filter_separates_income_from_expense() -> None:
    rules = [_rule("PAGO CUENTA DE TERCERO", "in", "income"), _rule("PAGO CUENTA DE TERCERO", "out", "expense")]
    assert match_category("PAGO CUENTA DE TERCERO", "income", rules) == "in"
    assert match_category("PAGO CUENTA DE TERCERO", "expense", rules) == "out"
    assert match_category("PAGO CUENTA DE TERCERO", "transfer", rules) is None


def test_trailing_space_in_a_pattern_is_a_word_boundary() -> None:
    rules = [_rule("GAS ", "svc")]
    assert match_category("GAS NATURAL", "expense", rules) == "svc"
    assert match_category("GASOLINERA", "expense", rules) is None
