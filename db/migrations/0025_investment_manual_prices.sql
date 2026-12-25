-- Prices typed by the user for instruments without a public price feed (funds,
-- debt): the "B" half of the market-value decision (2026-10).
--
-- BEFORE this file is applied (the code keeps running without it):
--   * Funds and debt positions keep showing cost only, as today, and saving a
--     manual price answers 503 with a clear Spanish message.
--
-- AFTER this file is applied:
--   * `investment_manual_prices` holds one price in MXN per symbol and day; a
--     position without a market price is valued with the newest one. Listed
--     instruments always keep their market close. No existing row is touched.
--
-- The whole file is idempotent: re-running it changes nothing further.

create table if not exists investment_manual_prices (
  symbol text not null check (length(symbol) between 1 and 32),
  price_date date not null,
  price_mxn numeric(28, 10) not null check (price_mxn > 0),
  source text check (source is null or length(source) <= 200),
  updated_at timestamptz not null default now(),
  primary key (symbol, price_date)
);
