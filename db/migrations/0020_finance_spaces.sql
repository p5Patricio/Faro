-- Finance spaces: every personal-finance record belongs to exactly one
-- "space", so the user's own money and the user's parents' money live side by
-- side in the same tables without ever mixing.
--
-- BEFORE this file is applied (the code in this repository is written to
-- keep running against a database that does not have it yet):
--   * There is no `finance_spaces` table and no `space_id` column. Every
--     /api/finance/* route (including GET /api/finance/spaces) answers 503
--     with a clear Spanish message, never a 500, and the Telegram bot skips
--     its run without advancing its cursor (Telegram keeps the updates, so
--     nothing is lost for the next run after the migration).
--
-- AFTER this file is applied:
--   * `finance_spaces` holds two rows: ('personal', 'Mis finanzas') and
--     ('familia', 'Mis papás'). Slugs are the stable identifiers the API uses
--     (`?space=<slug>`, default `personal`).
--   * `space_id` is NOT NULL on the tables below. Every row that already
--     existed is backfilled to the `personal` space by the column default
--     (nothing is moved, nothing is deleted).
--   * The column keeps `DEFAULT finance_personal_space_id()` on purpose: any
--     writer that does not know about spaces (an older process still running,
--     a raw INSERT, a restore of an old backup) lands in `personal` instead
--     of failing. This code always passes the space explicitly, so the
--     default never decides where the new code writes.
--   * Uniqueness that used to be global is now per space:
--       - one ACTIVE account per lower(name)          -> per space
--       - one budget per category and month (and the standing budget per
--         category)                                   -> per space
--       - one net-worth snapshot per date             -> per space
--       - the transaction idempotency key `client_id` -> per space
--     The one-pending-occurrence-per-bill index from 0013 is per BILL and a
--     bill belongs to one space, so it needs no change.
--
-- Per-table decision:
--   space_id added : finance_accounts, finance_transactions, finance_budgets,
--                    finance_net_worth_snapshots, finance_recurring_bills,
--                    finance_goals, finance_sync_batches.
--   inherits       : finance_net_worth_items (via snapshot_id) and
--                    finance_recurring_bill_payments (via bill_id): they have
--                    no meaning without their parent, and a duplicated column
--                    could disagree with it.
--   shared         : finance_categories stays one global catalog.
--
-- The whole file is idempotent: re-running it changes nothing further.

-- -- 1. The spaces ------------------------------------------------------------

create table if not exists finance_spaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists finance_spaces_slug_key
  on finance_spaces(slug);

insert into finance_spaces (slug, name) values
  ('personal', 'Mis finanzas'),
  ('familia',  'Mis papás')
on conflict (slug) do nothing;

create or replace function finance_personal_space_id() returns uuid
  language sql stable as
  $$ select id from finance_spaces where slug = 'personal' $$;

-- -- 2. space_id on every record table ---------------------------------------
-- ADD COLUMN with a non-volatile default backfills existing rows to `personal`.

alter table finance_accounts
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_transactions
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_budgets
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_net_worth_snapshots
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_recurring_bills
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_goals
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);
alter table finance_sync_batches
  add column if not exists space_id uuid not null
  default finance_personal_space_id() references finance_spaces(id);

-- -- 3. Per-space uniqueness --------------------------------------------------

drop index if exists finance_accounts_active_name_key;
create unique index if not exists finance_accounts_space_active_name_key
  on finance_accounts(space_id, lower(name)) where is_active;

drop index if exists finance_transactions_client_id_key;
create unique index if not exists finance_transactions_space_client_id_key
  on finance_transactions(space_id, client_id);
create index if not exists finance_transactions_space_occurred_idx
  on finance_transactions(space_id, occurred_at desc) where deleted_at is null;

drop index if exists finance_budgets_period_key;
drop index if exists finance_budgets_standing_key;
create unique index if not exists finance_budgets_space_period_key
  on finance_budgets(space_id, category_id, period_month) where period_month is not null;
create unique index if not exists finance_budgets_space_standing_key
  on finance_budgets(space_id, category_id) where period_month is null;

drop index if exists finance_net_worth_snapshots_date_key;
create unique index if not exists finance_net_worth_snapshots_space_date_key
  on finance_net_worth_snapshots(space_id, snapshot_date);

create index if not exists finance_recurring_bills_space_idx
  on finance_recurring_bills(space_id) where is_active;
create index if not exists finance_goals_space_idx
  on finance_goals(space_id);
