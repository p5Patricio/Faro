"""Overview summary endpoint for personal finance."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from api.dependencies import get_repository
from api.routers.finance.common import current_today, get_space, require_repository
from api.services.finance import MONTH_PATTERN, build_finance_summary
from collector.local_repository import LocalPostgresRepository

router = APIRouter()


@router.get("/summary")
def get_summary(
    month: str | None = Query(default=None, pattern=MONTH_PATTERN),
    space: str = Depends(get_space),
    repository: LocalPostgresRepository | None = Depends(get_repository),
):
    """One composed payload for the dashboard's overview screen. Degrades
    gracefully section-by-section (never a 500) when there isn't enough
    history yet: each section carries its own `data_sufficient` flag rather
    than the whole endpoint failing for a brand-new user with zero data.

    What each flag means. Every ``data_sufficient`` is derived from data except
    ``subscriptions``, which is always true: having no subscriptions is a true
    zero, not a gap in the data.

    * ``monthly_summary`` -- the month has at least one converted
      income/expense transaction. ``net_cents`` there is income minus
      ``spending_cents`` (savings are not spending); see
      ``compute_monthly_summary``.
    * ``emergency_fund`` / ``fire_number`` / ``investable_surplus`` -- there
      is a net-worth snapshot AND at least one trailing month met the
      coverage rule (decision D2: 5+ converted transactions). ``history``
      reports how many of the 3 trailing months counted, and how many of
      their rows were unconverted, so the UI can say "Estimado con N meses".
    * ``net_worth`` carries the liquidity figures the emergency fund is built
      from: ``liquid_assets_cents`` (base amounts of the assets flagged
      liquid; liabilities are NOT subtracted), ``liquid_items_count``,
      ``unclassified_items_count`` and ``liquidity_flags_available`` (false
      while migration 0013 is unapplied). ``emergency_fund`` is measured
      against liquid assets only; when no asset is flagged liquid and some
      asset is unclassified, or the flags are unavailable, its ``status`` is
      ``unclassified`` (no months) and the investable surplus stays gated with
      reason ``liquidity_unclassified``. ``fire_number`` still uses TOTAL net
      worth (assets minus liabilities) and remains an estimate.
    * ``cash_flow_forecast`` -- shown whenever there are bills committed in
      the window or overdue, even with no income history: the bills are facts
      from the schedule. ``income_data_sufficient`` says separately whether
      an income projection exists (a covered trailing month with income).
    """
    repository = require_repository(repository)
    today = current_today()
    target_month = month or today.strftime("%Y-%m")

    try:
        return build_finance_summary(repository, target_month=target_month, today=today, space=space)
    except RuntimeError:
        raise HTTPException(status_code=503, detail="No se pudo calcular el resumen financiero") from None
