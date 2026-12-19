"""Formatting helpers for backtest history rows and analyst consensus snapshots."""

from __future__ import annotations

from typing import Any

from api.services.formatting import _isoformat_value


def format_backtest_history_row(backtest: dict[str, Any]) -> dict[str, Any]:
    """Format a backtest record with metrics, params, and model metadata."""
    metrics = backtest.get("metrics") or {}
    params = backtest.get("params") or {}
    model = backtest.get("model_runs") or {}
    return {
        "id": backtest.get("id"),
        "name": backtest.get("name"),
        "started_at": backtest.get("started_at"),
        "ended_at": backtest.get("ended_at"),
        "created_at": backtest.get("created_at"),
        "metrics": {
            "total_return": metrics.get("total_return"),
            "max_drawdown": metrics.get("max_drawdown"),
            "profit_factor": metrics.get("profit_factor"),
            "active_trade_count": metrics.get("active_trade_count"),
            "trade_count": metrics.get("trade_count"),
            "win_rate": metrics.get("win_rate"),
            "exposure": metrics.get("exposure"),
            "final_equity": metrics.get("final_equity"),
        },
        "params": params,
        "model": {
            "name": model.get("model_name"),
            "version": model.get("model_version"),
            "run_id": backtest.get("model_run_id"),
            "feature_set": model.get("feature_set"),
            "label_method": model.get("label_method"),
            "horizon": model.get("horizon"),
        },
    }


def format_analyst_consensus(ticker: str, snapshot: dict[str, Any]) -> dict[str, Any]:
    """Format an analyst consensus snapshot for the API response schema."""
    return {
        "ticker": ticker.upper(),
        "source": snapshot.get("source"),
        "recommendation_key": snapshot.get("recommendation_key"),
        "recommendation_mean": snapshot.get("recommendation_mean"),
        "analyst_count": snapshot.get("analyst_count"),
        "strong_buy": snapshot.get("strong_buy"),
        "buy": snapshot.get("buy"),
        "hold": snapshot.get("hold"),
        "sell": snapshot.get("sell"),
        "strong_sell": snapshot.get("strong_sell"),
        "target_mean": snapshot.get("target_mean"),
        "target_median": snapshot.get("target_median"),
        "target_high": snapshot.get("target_high"),
        "target_low": snapshot.get("target_low"),
        "fetched_at": _isoformat_value(snapshot.get("fetched_at")),
    }
