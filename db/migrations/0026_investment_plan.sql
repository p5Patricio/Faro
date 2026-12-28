-- The user's investment plan: a target mix and a monthly contribution.
--
-- BEFORE this file is applied (the code keeps running without it):
--   * `/api/investments/plan` answers 503 with a clear Spanish message. The rest
--     of the investment pages work as today.
--
-- AFTER this file is applied:
--   * `investment_plan` holds one row (single user) and `investment_plan_targets`
--     one row per instrument. The API checks that targets add up to 100%.
--     No existing table or row is touched.
--
-- The whole file is idempotent: re-running it changes nothing further.

create table if not exists investment_plan (
  id smallint primary key default 1 check (id = 1),
  monthly_cents bigint not null check (monthly_cents >= 0),
  company_limit_pct numeric(5, 2) check (company_limit_pct > 0 and company_limit_pct <= 100),
  broker text not null check (length(broker) between 1 and 20)
);

create table if not exists investment_plan_targets (
  symbol text primary key check (length(symbol) between 1 and 32),
  instrument_type text not null check (length(instrument_type) between 1 and 20),
  sleeve text not null check (sleeve in ('indizada', 'patrimonial')),
  target_pct numeric(5, 2) not null check (target_pct > 0 and target_pct <= 100)
);
