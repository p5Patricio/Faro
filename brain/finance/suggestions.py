"""Category suggestions for uncategorized movements (pure: no database, no network).

The model only chooses a category for a merchant name. Amounts and dates are
never sent to it, and every answer is checked against the real categories.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from brain.finance.categorize import normalize_merchant

BATCH_SIZE = 15
MAX_MERCHANTS = 60
MIN_MERCHANT_LENGTH = 3
UNSURE = "no_se"

# What belongs in each seeded category. With the bare names the model sent a car
# parts shop to "Gastos Personales". A category without a hint uses its name.
HINTS = {
    "vivienda": "renta, hipoteca, predial, muebles y reparaciones de casa",
    "alimentacion": "supermercado, tiendita, mercado",
    "transporte": "gasolina, casetas, taxi, camión, taller, refacciones",
    "servicios": "luz, agua, gas, internet, celular",
    "salud": "farmacia, médicos, laboratorio, dentista",
    "educacion-hijos": "colegiaturas, útiles, cursos",
    "gastos-personales": "peluquería, cosméticos, regalos, gimnasio",
    "entretenimiento": "restaurantes, bares, cine, streaming, videojuegos, viajes",
    "ropa": "ropa y calzado",
    "ahorro-inversion": "traspasos a casa de bolsa, CETES, ahorro",
    "efectivo": "retiros de cajero",
    "transferencias-personas": "SPEI o transferencia a una persona",
    "pago-tarjeta": "pago de tarjeta de crédito",
}


def group_merchants(rows: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """One entry per merchant and kind, the most repeated first."""
    groups: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows:
        merchant = normalize_merchant(row["merchant"])
        if len(merchant) < MIN_MERCHANT_LENGTH:
            continue
        group = groups.setdefault((merchant, row["kind"]), {"merchant": merchant, "kind": row["kind"], "count": 0})
        group["count"] += 1
    return sorted(groups.values(), key=lambda g: (-g["count"], g["merchant"]))


def batches(groups: Sequence[Mapping[str, Any]]) -> list[list[Mapping[str, Any]]]:
    """Batches of a single kind, so each prompt lists only categories that apply."""
    result = []
    for kind in dict.fromkeys(group["kind"] for group in groups):
        same = [group for group in groups if group["kind"] == kind]
        result += [same[i : i + BATCH_SIZE] for i in range(0, len(same), BATCH_SIZE)]
    return result


def build_prompt(
    batch: Sequence[Mapping[str, Any]], categories: Iterable[Mapping[str, Any]]
) -> tuple[str, dict[str, Any]]:
    """The prompt and the JSON schema that limits the answer to real categories."""
    options = {c["slug"]: c["name"] for c in categories if c["kind"] == batch[0]["kind"]}
    noun = "ingreso" if batch[0]["kind"] == "income" else "cargo"
    prompt = (
        f"Clasifica cada {noun} de un estado de cuenta bancario mexicano en una categoría. "
        f"Si el nombre no alcanza para saberlo, usa {UNSURE}.\nCategorías:\n"
        + "\n".join(
            f"- {slug}: {name}" + (f" ({HINTS[slug]})" if slug in HINTS else "") for slug, name in options.items()
        )
        + "\n\nMovimientos:\n"
        + "\n".join(f"{number}. {group['merchant']}" for number, group in enumerate(batch, start=1))
    )
    item = {
        "type": "object",
        "properties": {
            "n": {"type": "integer"},
            "categoria": {"type": "string", "enum": [*options, UNSURE]},
        },
        "required": ["n", "categoria"],
    }
    return prompt, {
        "type": "object",
        "properties": {"movimientos": {"type": "array", "items": item}},
        "required": ["movimientos"],
    }


def read_answer(
    answer: Mapping[str, Any], batch: Sequence[Mapping[str, Any]], categories: Iterable[Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """The batch with a ``category_id`` each: None when the model was not sure,
    skipped it, or answered something that is not a category of that kind."""
    ids = {c["slug"]: str(c["id"]) for c in categories if c["kind"] == batch[0]["kind"]}
    rows = answer.get("movimientos")
    chosen = {
        row.get("n"): ids.get(str(row.get("categoria")))
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, Mapping)
    }
    return [{**group, "category_id": chosen.get(number)} for number, group in enumerate(batch, start=1)]
