-- LLM call audit log and versioned public-data outputs for the Gemini
-- integration (free tier, public market/news data only — never personal
-- finance, CFDI, or portfolio amounts).
--
-- `llm_calls` tracks every attempted or budget-skipped API call so Faro can
-- enforce daily per-model budgets (reset at midnight America/Los_Angeles,
-- matching Google AI Studio RPD windows) and show transparent usage metrics.
-- `llm_outputs` stores structured JSON outputs keyed by
-- `(kind, coalesce(subject, ''), as_of, prompt_version)`. Restatement rule:
-- new outputs are always inserted as new rows (never overwriting history);
-- readers take the newest row.
--
-- What happens BEFORE this migration is applied (applied by hand with
-- `py -3.14 -m db.migrate`):
--   * `/api/ai/status` answers 503 "falta aplicar la migración 0019".
--     Nothing else reads these tables.
-- What happens AFTER it is applied:
--   * Two empty tables (`llm_calls`, `llm_outputs`); nothing is backfilled.
--
-- Idempotent: `create table if not exists` / `create index if not exists`.

create table if not exists llm_calls (
  id uuid primary key default gen_random_uuid(),
  model text not null,
  kind text not null,
  called_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'error', 'skipped_budget')),
  input_tokens integer,
  output_tokens integer,
  error text
);

create index if not exists llm_calls_model_called_at_idx
  on llm_calls (model, called_at);

create table if not exists llm_outputs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  subject text,
  as_of timestamptz not null,
  model text not null,
  prompt_version text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create unique index if not exists llm_outputs_unique_key_idx
  on llm_outputs (kind, coalesce(subject, ''), as_of, prompt_version);

create index if not exists llm_outputs_kind_created_at_idx
  on llm_outputs (kind, created_at desc);
