-- Cash dividends and distributions per share, by ex-dividend date, for stocks,
-- ETFs and FIBRAs (amount in the asset's trading currency: USD, MXN or CAD).
-- `collector.run_dividend_job` fills it from yfinance as a non-fatal step of the
-- weekly cycle (`--job full_retrain`); it never deletes or updates a row.
--
-- Restatement is a new row: the key is (asset_id, ex_date, amount), so a
-- provider correction of an amount adds a row and readers take the newest
-- `fetched_at` per (asset_id, ex_date). Re-fetching the same history is a no-op.
--
-- BEFORE this migration is applied:
--   * `collector.run_dividend_job` reports `"status": "skipped"` and exits 0.
--   * `GET /api/simulator/portfolios/{id}/valuation` keeps answering, with
--     `dividend_yield: null` and a note saying dividends are not loaded yet.
-- AFTER it is applied:
--   * The table starts empty until the first job run (or the next weekly cycle);
--     from then on the valuation card shows the trailing 12-month dividend yield.

create table if not exists asset_dividends (
  asset_id uuid not null references assets(id) on delete cascade,
  ex_date date not null,
  amount numeric not null check (amount > 0),  -- per share, trading currency
  currency char(3) not null,
  source text not null,                        -- e.g. 'yfinance'
  fetched_at timestamptz not null default now(),

  primary key (asset_id, ex_date, amount)
);
