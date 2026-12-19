-- Finance category rules: local, rule-based auto-categorization of ledger rows
-- (no LLM, nothing leaves the machine).
--
-- BEFORE this file is applied (the code is written to keep running without it):
--   * There is no `finance_category_rules` table and the five categories below
--     do not exist. GET/PUT /api/finance/category-rules, POST
--     /api/finance/categorize and GET /api/finance/trend answer 503 with a
--     clear Spanish message, never a 500. Summary and transactions keep working.
--
-- AFTER this file is applied:
--   * `finance_categories` has five more shared categories: pension and
--     apoyos-gobierno (income), efectivo, transferencias-personas and
--     pago-tarjeta (expense, bucket necesidad).
--   * `finance_category_rules` maps a case-insensitive substring of the
--     normalized merchant to a category. `space_id` NULL = global seed rule;
--     a space id = a rule the user taught in that space (`learned`).
--     Lower `priority` wins: learned rules are written with 10, seeds use 100.
--   * Global seed rules cover the BBVA statement strings seen in real data.
--   * Nothing existing is changed: no transaction is re-categorized by this
--     file (rules are applied by the API / importer, only to uncategorized rows).
--
-- The whole file is idempotent: re-running it changes nothing further.

-- -- 1. New shared categories -------------------------------------------------

insert into finance_categories (slug, name, kind, budget_bucket, emoji) values
  ('pension',                 'Pensión',                   'income',  null,        '🧓'),
  ('apoyos-gobierno',         'Apoyos de gobierno',        'income',  null,        '🏛'),
  ('efectivo',                'Efectivo (retiros)',        'expense', 'necesidad', '💵'),
  ('transferencias-personas', 'Transferencias a personas', 'expense', 'necesidad', '🔁'),
  ('pago-tarjeta',            'Pago de tarjeta',           'expense', 'necesidad', '💳')
on conflict do nothing;

-- -- 2. The rules table -------------------------------------------------------

create table if not exists finance_category_rules (
  id uuid primary key default gen_random_uuid(),
  space_id uuid references finance_spaces(id),            -- null = global seed rule
  pattern text not null,                                   -- substring of the normalized merchant
  kind text check (kind is null or kind in ('income', 'expense')),
  category_id uuid not null references finance_categories(id) on delete cascade,
  priority integer not null default 100,                   -- lower wins
  source text not null check (source in ('seed', 'learned')),
  created_at timestamptz not null default now()
);

create unique index if not exists finance_category_rules_key
  on finance_category_rules (
    coalesce(space_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(pattern),
    coalesce(kind, '')
  );

-- -- 3. Global seed rules -----------------------------------------------------

insert into finance_category_rules (space_id, pattern, kind, category_id, priority, source)
select null, v.pattern, v.kind, c.id, 100, 'seed'
from (values
  ('ISSSTE PAGO NOMINA', null, 'pension'),
  ('PAGO NOMINA', null, 'pension'),
  ('SPEI RECIBIDO', null, 'otros-ingresos'),
  ('PAGO CUENTA DE TERCERO', 'income', 'otros-ingresos'),
  ('DISPOS.EFECTIVO', 'income', 'otros-ingresos'),
  ('RETIRO CAJERO', 'expense', 'efectivo'),
  ('RET CAJ', 'expense', 'efectivo'),
  ('RETIRO EN VENTANILLA', 'expense', 'efectivo'),
  ('SPEI ENVIADO', 'expense', 'transferencias-personas'),
  ('PAGO CUENTA DE TERCERO', 'expense', 'transferencias-personas'),
  ('PAGO TARJETA DE CREDITO', 'expense', 'pago-tarjeta'),
  ('COSTCO', 'expense', 'alimentacion'),
  ('SORIANA', 'expense', 'alimentacion'),
  ('CHEDRAUI', 'expense', 'alimentacion'),
  ('LA COMER', 'expense', 'alimentacion'),
  ('WAL MART', 'expense', 'alimentacion'),
  ('WALMART', 'expense', 'alimentacion'),
  ('BODEGA AURRERA', 'expense', 'alimentacion'),
  ('OXXO', 'expense', 'alimentacion'),
  ('FRUTERIA', 'expense', 'alimentacion'),
  ('POLLERIA', 'expense', 'alimentacion'),
  ('SUKARNE', 'expense', 'alimentacion'),
  ('CARNICERIA', 'expense', 'alimentacion'),
  ('PANADERIA', 'expense', 'alimentacion'),
  ('EXTRA ', 'expense', 'alimentacion'),
  ('DULCES', 'expense', 'alimentacion'),
  ('GASOL', 'expense', 'transporte'),
  ('GASOLINERA', 'expense', 'transporte'),
  ('AUTOZONE', 'expense', 'transporte'),
  ('SEG DINAM', 'expense', 'transporte'),
  ('UBER', 'expense', 'transporte'),
  ('DIDI', 'expense', 'transporte'),
  ('CASETA', 'expense', 'transporte'),
  ('TSK', 'expense', 'transporte'),
  ('TELMEX', 'expense', 'servicios'),
  ('TELEFONOS DE MEXICO', 'expense', 'servicios'),
  ('CFE', 'expense', 'servicios'),
  ('SIMAPAG', 'expense', 'servicios'),
  ('GAS IMPERIAL', 'expense', 'servicios'),
  ('GAS ', 'expense', 'servicios'),
  ('IZZI', 'expense', 'servicios'),
  ('TOTALPLAY', 'expense', 'servicios'),
  ('TELCEL', 'expense', 'servicios'),
  ('MUNICIPIO GUANAJUATO', 'expense', 'vivienda'),
  ('FERRETER', 'expense', 'vivienda'),
  ('FARMACIA', 'expense', 'salud'),
  ('DR ', 'expense', 'salud'),
  ('HOSPITAL', 'expense', 'salud'),
  ('LABORATORIO', 'expense', 'salud'),
  ('NETFLIX', 'expense', 'entretenimiento'),
  ('SPOTIFY', 'expense', 'entretenimiento'),
  ('YOUTUBE', 'expense', 'entretenimiento'),
  ('DISNEY', 'expense', 'entretenimiento'),
  ('MAX ', 'expense', 'entretenimiento'),
  ('CINEPOLIS', 'expense', 'entretenimiento'),
  ('VIX', 'expense', 'entretenimiento'),
  ('AMAZON', 'expense', 'gastos-personales'),
  ('MERCADOLIBRE', 'expense', 'gastos-personales'),
  ('MERPAGO', 'expense', 'gastos-personales'),
  ('MERCADO PAGO', 'expense', 'gastos-personales')
) as v(pattern, kind, slug)
join finance_categories c on c.slug = v.slug
on conflict do nothing;
