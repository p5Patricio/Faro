"""FastAPI dependency providers and database connection pool lifecycle for the Faro API."""

from __future__ import annotations

from fastapi import Header, HTTPException
from psycopg_pool import ConnectionPool

from app_config import AppConfig
from collector.local_repository import LocalPostgresConfig, LocalPostgresRepository

APP_CONFIG = AppConfig.from_env()

_POOL: ConnectionPool | None = None


def init_pool() -> None:
    """Initialize and open the shared PostgreSQL connection pool."""
    global _POOL
    try:
        dsn = LocalPostgresConfig.from_env().dsn
        _POOL = ConnectionPool(conninfo=dsn, configure=LocalPostgresRepository._configure, open=False)
        _POOL.open()
    except RuntimeError:
        _POOL = None


def close_pool() -> None:
    """Close and release the shared PostgreSQL connection pool if open."""
    global _POOL
    if _POOL is not None:
        _POOL.close()
        _POOL = None


def get_repository() -> LocalPostgresRepository | None:
    """Return a repository bound to the shared pool, or None if unavailable."""
    if _POOL is None:
        return None
    return LocalPostgresRepository(pool=_POOL)


def require_known_origin(origin: str | None = Header(default=None)) -> None:
    """Refuse a request sent by another website open in the user's browser.

    CORS hides the answer from that page but still lets a bodyless POST run.
    """
    if origin is not None and origin not in APP_CONFIG.cors_origins:
        raise HTTPException(status_code=403, detail="Esta acción solo se puede iniciar desde Faro.")


def get_app_config() -> AppConfig:
    """Return the active application configuration singleton."""
    return APP_CONFIG
