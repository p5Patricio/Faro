"""Shared HTTP error helpers for the Faro API."""

from __future__ import annotations

from fastapi import HTTPException

DATABASE_UNAVAILABLE_DETAIL = (
    "La base de datos no está disponible; falta información aquí hasta que vuelva a responder."
)


def database_unavailable() -> HTTPException:
    return HTTPException(status_code=503, detail=DATABASE_UNAVAILABLE_DETAIL)
