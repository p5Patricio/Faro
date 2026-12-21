-- Simulator: hypothetical portfolios priced with real daily closes.
--
-- BEFORE this file is applied (the code keeps running without it):
--   * There are no simulator tables. Every /api/simulator endpoint answers 503
--     with a clear Spanish message, never a 500. Nothing else changes.
--
-- AFTER this file is applied:
--   * `sim_portfolios` holds named hypothetical portfolios.
--   * `sim_trades` holds their buys and sells: ticker, side, trade date,
--     quantity and an optional fee. The price is never stored: it is always
--     the real close of the trade date read from `prices`.
--   * Deleting a portfolio deletes its trades. No existing table or row is
--     touched: simulations never mix with the real investment ledger.
--
-- The whole file is idempotent: re-running it changes nothing further.

create table if not exists sim_portfolios (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 80),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists sim_trades (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references sim_portfolios(id) on delete cascade,
  ticker text not null,
  side text not null check (side in ('buy', 'sell')),
  trade_date date not null,
  quantity numeric(28, 10) not null check (quantity > 0),
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  created_at timestamptz not null default now()
);

create index if not exists sim_trades_portfolio_idx on sim_trades (portfolio_id, trade_date);
