-- Yearly figures per country (GDP, growth, inflation, debt, unemployment, population)
-- from the IMF World Economic Outlook, published in April and October.
-- `collector.run_country_job` fills it as a non-fatal step of the weekly cycle.
--
-- BEFORE this file is applied (the code keeps running without it):
--   * `collector.run_country_job` reports `"status": "skipped"` and exits 0.
--   * `GET /api/macro/countries` answers 503 with a clear Spanish message; the rest
--     of the Macro page works as today.
--
-- AFTER this file is applied:
--   * `country_indicators` exists, empty until the first run of the job.
--     No existing table or row is touched.
--
-- Restatement is a new row: each edition revises past years, so `edition` is part of
-- the key and readers take the newest `fetched_at`. The file is idempotent.

create table if not exists country_indicators (
  country char(3) not null check (country = upper(country)),  -- ISO 3166-1 alpha-3
  indicator text not null check (length(indicator) between 1 and 30),  -- the IMF code
  year smallint not null check (year between 1900 and 2100),
  edition text not null check (length(edition) between 1 and 120),
  value numeric not null,
  fetched_at timestamptz not null default now(),

  primary key (country, indicator, year, edition)
);
