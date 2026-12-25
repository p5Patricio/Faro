-- Decision journal: what the user decided about an asset, why, and what would
-- change their mind, written before the outcome is known.
--
-- BEFORE this file is applied (the code keeps running without it):
--   * Every /api/journal endpoint answers 503 with a clear Spanish message.
--
-- AFTER this file is applied:
--   * `investment_decisions` holds one row per decision. The API sets the day and
--     never edits a row, so a thesis cannot be rewritten once the price has moved.
--   * Results at 30, 90 and 365 days are computed on every read from `prices`;
--     nothing derived is stored. No existing table or row is touched.
--
-- The whole file is idempotent: re-running it changes nothing further.

create table if not exists investment_decisions (
  id uuid primary key default gen_random_uuid(),
  decided_on date not null,
  ticker text not null check (length(ticker) between 1 and 32),
  action text not null check (action in ('buy', 'sell', 'hold', 'avoid')),
  thesis text not null check (length(btrim(thesis)) between 1 and 2000),
  change_my_mind text not null check (length(btrim(change_my_mind)) between 1 and 1000),
  confidence_pct smallint not null check (confidence_pct between 50 and 100),
  created_at timestamptz not null default now()
);

create index if not exists investment_decisions_day_idx on investment_decisions (decided_on desc);
