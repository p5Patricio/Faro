# Audit remediation (2026-12-18 audit)

Objective: fix every weak point found in the 2026-12-18 audit without adding new features. Branch
per block off `main` (`claude/remediation-<block>`), one PR per block (~600 lines max, tests included).
Runners: `.venv/bin/python -m pytest -q`, `cd ui && npm run lint && npm test && npm run build`.
Writers: Antigravity `agy-delegate -m "Orchestrator (Neon)"` for bulk units, verified by Claude; Claude
writes small and judgement-heavy units inline. Delivery strategy: `ask-on-risk`, one PR per block.

## Specs

- S1 No invented data: "no puede haber información inventada ni precargargada cuando falta información
  real, entonces Hay que dejar un mensaje claro cuando falta información, de simplemente falta
  información aquí en vez de inventarla". Applies to the API (no synthetic fallback on any route) and to
  every UI page (no placeholder numbers, no demo data, no silent "N/D").
- S2 Python 3.14: "es importante actualizar a la versión 3.14 de Python". The `.venv`, CI, docs and
  `runtime.txt`/project metadata all say 3.14, and every trained model still loads and predicts the same.
- S3 WSL only: "Todo el proyecto va a estar en WSL". Windows-only scripts, wording and commands go away;
  setup, transfer and operation are documented and scripted for WSL (Ubuntu-24.04) only.
- S4 Code quality: "Hay que evitar a toda costa el código spaghetti y seguir las mejores prácticas de
  código en Python". Layered backend (routers → services → repositories, pure `brain/`), typed, linted,
  no giant modules, no swallowed exceptions; same discipline for the React code.
- S5 Skills: "Usa las skills que consideras necesarias". See "Skills per block" below.
- S6 No new features now: "Por ahora no implementaremos nuevas funcionalidades de las que me
  recomendaste, pero si hay que dejar las listas en documentación". The list lives in
  `docs/research/funcionalidades-propuestas.md`; nothing from it is implemented in this plan.
- S7 Antigravity: "revisa de nuevo el uso de antigravity ... Busca específicamente el modelo orquestador
  de Neon. Y si no lo puedes usar, notífícamelo antes de que lances a agentes propios." Verified
  2026-12-18: `agy-delegate -m "Orchestrator (Neon)"` works (exit 0, 17 s). The `flash`/`pro` tier aliases
  fail (exit 14, they resolve to `Gemini 3.8 Flash (High)` / `Gemini 3.1 Pro (High)`, not on the plan), so
  always pass `-m` explicitly. If Neon stops working, tell the user before launching Claude subagents.

## Findings being fixed (evidence from the audit)

| ID | Finding | Evidence |
|---|---|---|
| F1 | Daily cycle exits 1 every day since at least 2026-12-11: data steps succeed, the notifier crashes | `ops/notify_operational_job.py:77` does `len(errors)`; `collector/run_macro_job.py:47,53` and `collector/run_market_cap_job.py:48,80,107` write `errors` as an int; same assumption in `ops/retrain_batched.py:77` |
| F2 | Jobs start before PostgreSQL is ready ("the database system is starting up", 2026-12-18) | Units use `After=postgresql.service` (a oneshot meta-unit); real cluster is `postgresql@18-main.service`; no connection retry in `ops/run_local_scheduler.py` or job entry points |
| F3 | DB-unavailable runs of macro/market_cap report `skipped` with exit 0, and they are non-fatal steps | `collector/run_macro_job.py` `_skipped`, `ops/run_local_scheduler.py:54` `NON_FATAL_STEPS` |
| F4 | Synthetic data served silently (`ALLOW_DEMO_FALLBACK=true` in the running instance) | `api/main.py:241-520` and `should_use_demo_ticker` (line 742); only `api/routers/markets.py` carries `is_demo` |
| F5 | `.venv` is Python 3.12.3, `runtime.txt` says 3.12.8, AGENTS.md and CI say 3.14; Python 3.14 is not installed in WSL | `python3.14: command not found`; `.github/workflows/ci.yml:42` |
| F6 | `.venv/bin/pytest` cannot import `collector` | No `pyproject.toml`/`pytest.ini`; only `python -m pytest` works |
| F7 | Giant modules | `collector/local_repository.py` 2,166 lines, `api/main.py` 1,337, `api/routers/finance.py` 704, `ops/finance_bot.py` 669 |
| F8 | FX rate and percentages typed as `float` in request models | `api/routers/finance.py:105,116,126` |
| F9 | XML safety by substring check, no `defusedxml` | `brain/finance/cfdi.py:54`, `brain/investments/retenciones.py:96` |
| F10 | f-string SQL with interpolated order/clauses (values are parameterized) | `collector/local_repository.py:773,851,875,1394`, `collector/cfdi_repository.py:28`, `collector/retention_repository.py:30,39` |
| F11 | CORS accepts `*` from the environment | `app_config.py:69` |
| F12 | Report schemas differ per job (no shared contract) | macro `{status, series, errors}`, market cap `{status, stored, errors, markets}` vs list-shaped jobs |
| F13 | Windows leftovers | 14 `ops/*.ps1`, Windows wording in `ops/backup_db.py:9,203`, `ops/finance_bot.py:4,641`, `py -3.14` command shown in `ui/src/features/markets-detail/MarketsPage.tsx:2006` |
| F14 | CI gaps | Vitest not run; CI PostgreSQL 16 vs local 18 |
| F15 | Main JS chunk 976 kB (305 kB gzip) | Home, Mercados, Finanzas, Telegram, `SlicedWaves`, gsap and motion imported eagerly (`ui/src/App.tsx:3-7`, `ui/src/app/AppShell.tsx:4-10`) |
| F16 | Ad hoc data fetching: no cache, abort or dedupe; 1-second parent re-renders | ~7 hand-written hooks (`useHomeResource.ts`, `useFinanceApi.ts`, ...); `setInterval` in `useHomeDashboardData.ts:90`, `NextAnalysisBanner.tsx:41`, `TelegramPage.tsx:119` |
| F17 | Giant components | `MarketsPage.tsx` 2,243, `MagicBento.tsx` 1,442, `TelegramPage.tsx` 823, `HomeCards.tsx` 739 |
| F18 | Technical jargon shown to the user | Model chips `extra_trees:auto_…`, `technical_v2`, `triple_barrier`, rule IDs on Telegram, English alert texts, "piramidado", "Reporto" |
| F19 | Freshness not shown or flagged | Prediction age, model age (AAPL model from 2026-10-26), heatmap without as-of, crypto as of 2026-12-16 with no stale mark |
| F20 | Empty states without a first action; misleading reconciliation | Finanzas forms far below the message; Inversiones shows red "FALTA CONSTANCIA" when the annual constancia was simply not imported yet; no nudge when the last operation is months old |
| F21 | Forms | One generic error string, no `aria-invalid`, server message dropped, `window.confirm` delete with no undo, CFDI/constancia XML pasted as text (no file upload) |
| F22 | Accessibility gaps | Weak focus indicators (`outline-none`), digit-roller text read by screen readers, small touch targets (`p-1`), reduced motion not checked in `StaggeredMenu`/`MagicBento`, `⌘ K` hint on every platform, heatmap 101 tab stops |
| F23 | Confusing data on Home and Telegram | Duplicate headlines with opposite sentiment, links to `finnhub.io/api/news?id=…`, unexplained "+1203" and "2/5", old alerts listed one ticker per row |

## Blocks (one PR each, in order)

Phase 0 — operations (urgent, small)

- B0.1 Job report contract (F1, F3, F12). `ops/job_report.py` defines the contract (`errors`/`skipped`
  as lists of `{item, reason}` issues, `failed` only for a whole-job failure, `status` + `reason`) and the
  tolerant readers; macro and market cap emit lists; the notifier and `retrain_batched` read only through
  it; "DB unavailable" is `status: failed`, `failed: 1`, exit 1 (still non-fatal for the cycle). Tests: one
  per rule plus the real report shapes. Every other producer already wrote lists with `failed`.
- B0.2 Database readiness (F2). Faro's units are systemd *user* units, which cannot order themselves
  after the *system* unit `postgresql@18-main.service`, so `After=postgresql.service` never waited. Every
  database unit runs `ExecStartPre=.venv/bin/python -m db.wait --timeout 180` (`db/wait.py`: same DSN as
  the jobs, exponential backoff, exit 1 after the timeout). Risk: item 5 (environment).

Phase 1 — Python 3.14 and WSL only

- B1.1 🧑 Install Python 3.14 in WSL (deadsnakes PPA, needs `sudo`; the user runs it). Then recreate
  `.venv` with 3.14 and the pinned `requirements.txt`; check torch/transformers wheels for 3.14.
  Differential check: before and after, load every `models/*.joblib` and run inference for a fixed date;
  predictions must match. Restart units. Risk: item 5.
- B1.2 Project metadata (F5, F6). `pyproject.toml`: `requires-python = ">=3.14"`,
  `[tool.pytest.ini_options] pythonpath = ["."]`, `testpaths`, ruff config (`target-version = "py314"`);
  delete `runtime.txt`; dev requirements split (`requirements-dev.txt` with pytest, ruff, mypy).
- B1.3 WSL only (F13). Delete the 14 `ops/*.ps1`; replace `ops/prepare_transfer.ps1` with
  `ops/linux/prepare_transfer.sh`; add `ops/linux/setup_wsl.sh` (Python 3.14, PostgreSQL 18 on 5433,
  Node 24); remove Windows wording from code and docs (`AGENTS.md`, `docs/MIGRACION-NUEVA-PC.md`,
  `ops/backup_db.py`, `ops/finance_bot.py`).
- B1.4 CI (F14). PostgreSQL 18 service, Python 3.14, add `npm test` (Vitest), ruff check.

Phase 2 — no invented data (S1)

- B2.1 API: remove the demo fallback (F4). Delete `ALLOW_DEMO_FALLBACK`, `should_use_demo_ticker` and every
  synthetic generator. One contract for missing data: DB down → 503 with a clear Spanish `detail`; data
  simply absent → 200 with `data_sufficient: false`, `reason_code` and `reason` (the shape Macro already
  uses). Tests per route family. Risk: item 3 (response contract the UI consumes; requested change).
- B2.2 UI: one `MissingData` component ("Falta información aquí" + why + what to do) and one `DataBadge`
  (source, as-of, "Desactualizado"); remove demo banners/chips; replace silent "N/D"/"—" with the reason;
  sweep `ui/src` for hard-coded sample values outside tests.

Phase 3 — backend structure (S4)

- B3.1 Split `api/main.py` (F7): app factory + routers per domain (prices, analysis, predictions, assets,
  backtests, paper trading, health). HTTP only in routers; logic in `services/`; behavior unchanged
  (differential check of responses before/after).
- B3.2 Split `collector/local_repository.py` by domain (market data, models/predictions, notifications,
  ingestion runs), keeping one connection helper; whitelist dynamic SQL with `psycopg.sql` (F10).
- B3.3 Safety and types: `Decimal` in request models (F8), `defusedxml` (F9), refuse CORS `*` outside
  tests (F11), no broad `except` without re-raise or recorded failure; ruff rule sets
  (`E,F,I,B,UP,SIM,RUF,DTZ`) and mypy on touched packages, enforced in CI.
- B3.4 Split `ops/finance_bot.py` and `api/routers/finance.py` (F7) along the same layering.
- B3.5 Triage Dependabot #9–#11 (fix #9, which fails CI).

Phase 4 — frontend structure and performance (S4)

- B4.1 Fetch layer (F16): TanStack Query, one `apiError` helper, abort on unmount, cache and refetch
  rules; countdowns isolated in leaf components so parents stop re-rendering every second.
- B4.2 Bundle (F15): lazy-load every route, `SlicedWaves`, gsap plugins; pause the canvas when the tab is
  hidden; one `useReducedMotion` hook; target main chunk under 300 kB.
- B4.3 Split giant components (F17): `MarketsPage.tsx` per tab, `HomeCards.tsx` per card,
  `TelegramPage.tsx` per section, without behavior change (Vitest green before and after).

Phase 5 — UX fixes (no new features)

- B5.1 Plain language (F18, F13): Mercados Precio/Riesgo/Resumen/Auditoría tabs, model details behind
  "Detalles técnicos", no CLI command in the UI, Spanish alert texts, rule names without raw IDs,
  explanations for accounting terms.
- B5.2 Freshness and trust (F19, F23): model and prediction age with stale marks, heatmap as-of and tiles
  without % explained, news grouped by headline with the original source link, sentiment and "2/5"
  explained, Telegram notifications grouped and dated.
- B5.3 Empty states and Inversiones context (F20): primary action at the top of each empty state;
  reconciliation says "aún no importas la constancia de <año>" instead of a red error; banner when the
  latest operation is older than 45 days.
- B5.4 Forms and imports (F21): per-field errors with `aria-invalid`, server message shown, toast with
  "Deshacer" instead of `window.confirm`, last category/account remembered; drag-and-drop multi-file XML
  import with per-file result ("nuevo / ya existía / error: motivo").
- B5.5 Accessibility (F22): visible focus rings, digit roller `aria-hidden` with a readable value,
  44 px touch targets, reduced motion everywhere, platform-aware shortcut hint, arrow-key navigation in
  the treemap, axe checks in Vitest.
- B5.6 (needs the user's yes) "Requiere atención" panel on Inicio built only from existing endpoints
  (failed jobs, stale data, missing configuration, pending constancias). It is a UX change, not one of the
  researched features, but it adds a new card, so it waits for approval.

Outside the repository

- Antigravity tier aliases (`flash`, `pro`) map to models the plan does not have. Workaround in use:
  `-m "Orchestrator (Neon)"`. Fixing the plugin mapping touches the user's tooling config: ask first.
- Skills: installed and used where they apply — `python-patterns`, `fastapi-python`,
  `python-testing-patterns`, `ux-writing`, `accessibility`, `frontend-design`, `work-unit-commits`,
  `chained-pr`. Missing ones worth adding from `npx autoskills --dry-run` in `ui/`:
  `react-best-practices`, `composition-patterns`, `vitest`, `gsap-performance`. `autoskills -y` installs
  the whole list (including irrelevant ones such as `deploy-to-vercel`), so install these individually.

## Skills per block

| Blocks | Skills |
|---|---|
| B0.x, B1.x, B3.x | `python-patterns`, `python-testing-patterns`, `fastapi-python` |
| B2.1 | `fastapi-python`, `python-testing-patterns` |
| B2.2, B5.1, B5.2, B5.3 | `ux-writing`, `frontend-design` |
| B4.x | `react-best-practices`*, `vitest`*, `gsap-performance`* (*to install) |
| B5.4, B5.5 | `accessibility`, `ux-writing` |
| every PR | `work-unit-commits`, `chained-pr` |

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T0 | S1–S7 | inline | done: this plan + feature list | — |
| B0.1 | S4 | inline | done (RED 7 failing → GREEN; suite 1,028 passed) | see Log L4 |
| B0.2 | S3, S4 | inline | done (unit test RED → GREEN; suite 1,038 passed) | see Log L5 |
| B1.1 | S2 | inline (uv, user space) | done; live `.venv` swap after merge | claude/remediation-b1-1 |
| B1.2 | S2, S4 | inline + Neon (mechanical lint) | done | 857c9e4 |
| B1.3 | S3 | delegated (Neon, bulk deletions/docs) | done | claude/remediation-b1-3 |
| B1.4 | S2, S3 | inline | done (CI result on the PR) | ee8e866 |
| B2.1 | S1 | delegated (Neon) | done | claude/remediation-b2-1 |
| B2.2 | S1 | delegated (Neon) | done | claude/remediation-b2-2 |
| B3.1 | S4 | delegated (Neon) | done | claude/remediation-b3-1 |
| B3.2 | S4 | delegated (Neon) | done | claude/remediation-b3-2 |
| B3.3 | S4 | delegated (Neon) | done (verifier: no blockers) | claude/remediation-b3-3 |
| B3.4 | S4 | delegated (Neon) | done | claude/remediation-b3-4 |
| B3.5 | S4 | inline | done (npm + Actions); Python bumps moved to B1.1 | claude/remediation-b3-5 |
| B4.1 | S4 | delegated (Neon) | done | claude/remediation-b4-1 |
| B4.2 | S4 | delegated (Neon) | done | claude/remediation-b4-2 |
| B4.3 | S4 | delegated (Neon) | done | claude/remediation-b4-3 |
| B5.1 | S1, S4 | delegated (Neon) | done | claude/remediation-b5-1 |
| B5.2 | S1 | delegated (Neon) | done | claude/remediation-b5-2 |
| B5.3 | S1 | delegated (Neon) | done | claude/remediation-b5-3 |
| B5.4 | S4 | delegated (Claude Sonnet; Neon quota exhausted) | done | claude/remediation-b5-4 |
| B5.5 | S4 | delegated (Claude Sonnet; Neon quota exhausted) | done | claude/remediation-b5-5 |
| B5.6 | — | delegated (Claude Sonnet) | done (user said "Yes, build it") | claude/remediation-b5-6 |

## Log

- L1 (2026-12-18, user, verbatim): "Hay que crear un plan para atacar todos los puntos débiles que
  encontraste en el proyecto. Sin dudas son bastantes, obviamente no puede haber información inventada ni
  precargargada cuando falta información real, entonces Hay que dejar un mensaje claro cuando falta
  información, de simplemente falta información aquí en vez de inventarla. También es importante
  actualizar a la versión 3.14 de Python. Todo el proyecto va a estar en WSL. Hay que evitar a toda costa
  el código spaghetti y seguir las mejores prácticas de código en Python. Usa las skills que consideras
  necesarias, yo solo te di las herramientas para obtenerlas. Por ahora no implementaremos nuevas
  funcionalidades de las que me recomendaste, pero si hay que dejar las listas en documentación. Y revisa
  de nuevo el uso de antigravity porque sí que tienes el plugin para usar agentes de antigravity. Busca
  específicamente el modelo orquestador de Neon. Y si no lo puedes usar, notífícamelo antes de que lances
  a agentes propios."
- L2 (2026-12-18): audit baseline — backend 1,020 passed + 1 skipped (`python -m pytest`), UI 186 Vitest
  passed, lint clean, build OK with a 976 kB main chunk. Daily cycle failing (F1, F2).
- L3 (2026-12-18): Antigravity check — `agy models` lists `Orchestrator (Neon)`; a read-only test with
  `agy-delegate -m "Orchestrator (Neon)"` returned the right answer. Tier aliases broken (S7).
- L4 (2026-12-18): B0.1 done inline on `claude/remediation-b0-1`. RED: 7 new tests failed (TypeError
  `len(int)`, missing `status`, exit 0 on DB outage). GREEN: `tests/test_job_report.py` 7 passed, full
  suite 1,028 passed + 1 skipped. Differential: the notifier now reads the real `reports/*.json` (legacy
  integer `errors` in macro/market cap) and renders `market_cap_job.json: failed=0 errors=2` instead of
  crashing; every other real report already carried `failed`, so the dropped `failed = len(errors)`
  fallback changes nothing for them. Risk: none.
- L5 (2026-12-18): B0.2 done inline on `claude/remediation-b0-2`. `tests/test_db_wait.py` 10 passed
  (the unit-file test was RED for the 7 units before the edit; `wait_for_db` was written before its two
  tests, so those were not observed RED). `python -m db.wait --timeout 5` against the live DB: ready after
  1 attempt, exit 0. The installed units are refreshed only after merge (`ops/linux/install_systemd.sh`),
  because the live services run from this working tree. Risk: item 5.
- L6 (2026-12-18): B1.2 + B1.4 on `claude/remediation-b1-2`. `pyproject.toml` (pytest pythonpath,
  ruff py314/120/E,F,I,UP,B with FastAPI calls immune to B008); `.venv/bin/pytest` now works (1,038
  passed). Ruff baseline 210 errors: 128 auto-fixed, 108 fixed by Neon (wrapping, E402, B905, PEP 695);
  checked: `ruff check .` clean, suite unchanged, the moved imports in `ops/materialize_*_batch.py` read no
  environment at import time. CI: PostgreSQL 18, `ruff check .`, `npm test`; `requirements-dev.txt`;
  `runtime.txt` removed. Job names kept so required checks do not change. Risk: item 5 (CI).
- L7 (2026-12-18): a `git commit -a` in B0.2 swept the local `.atl/skill-registry.md` cache into the PR;
  reverted in c769ef1. Stage explicit paths only.
- L8 (2026-12-18): B1.3 by Neon on `claude/remediation-b1-3`: 14 `ops/*.ps1` removed,
  `ops/linux/setup_wsl.sh` and `ops/linux/prepare_transfer.sh` added (executable, `bash -n` OK), Windows
  wording replaced in docstrings/comments/docs (historical docs untouched). Checked by Claude: Python diff
  is text-only, ruff clean, suite 1,038 passed. Risk: item 5 (setup scripts are not run in CI).
- L9 (2026-12-18): B2.1 by Neon on `claude/remediation-b2-1`: demo generators, `ALLOW_DEMO_FALLBACK`,
  `is_demo` and the `demo_data` alert removed; `api/errors.py` `database_unavailable()` → 503 "La base de
  datos no está disponible; falta información aquí hasta que vuelva a responder."; unknown ticker → 404.
  `tests/test_no_synthetic_data.py` covers every former demo route. Claude fixed
  `tests/test_api_hardening.py` (it relied on demo data). Suite 1,066 passed + 1 skipped, ruff clean.
  Risk: item 3 (response contract the UI reads; requested change, UI follows in B2.2).
- L10 (2026-12-18): B2.2 by Neon on `claude/remediation-b2-2`: `MissingData` ("Falta información aquí"
  + reason + hint + retry) and `MissingValue`; `lib/apiError.ts`; demo banners/chips and `is_demo` gone;
  `EmptyState` no longer shows shell commands; 'N/D' and missing-number "—" replaced in Mercados, Panorama,
  Inicio and Mapa de calor (Claude finished Gauge and TransactionsPanel). Vitest 189 passed, lint clean,
  build OK (main chunk still 979 kB, B4.2).
- L11 (2026-12-18): independent Neon verifier on B2.1+B2.2 found 2 blockers (Mercados defaulted a failed
  analysis to "Mantener"/0% and swallowed analysis/alerts/paper-run errors) and S1 gaps (hash-derived
  heatmap market caps shown as "estimada", `change_pct = 0` with one close, risk profile defaults on DB
  error, `?? 0` amounts, swallowed 503 details in macro/finance/home). One correction batch by Neon fixed
  all; checked by Claude: ruff clean, pytest 1,070 passed, Vitest 193 passed, build OK.
- L12 (2026-12-18): B3.1 by Neon: `api/main.py` 1,128 → 133 lines (app factory + middleware);
  `api/dependencies.py`, `api/schemas.py`, `api/errors.py`, six HTTP-only routers, `api/services/` with no
  FastAPI imports; `tests/test_api_structure.py` pins the 49 routes. Differential by Claude against the
  live DB (read-only GETs, base `claude/remediation-b2-2` in a temp worktree vs this branch): 17 routes,
  identical status and bodies. Pytest 1,071 passed, ruff clean. Risk: none.
- L13 (2026-12-18): B3.2 by Neon: `collector/local_repository.py` 2,166 → 88-line facade over
  `collector/repositories/` (base + 10 domain mixins, all < 370 lines); dynamic SQL via `psycopg.sql` and
  `validate_order_direction` (F10), also in the CFDI and retention repositories; 65 public methods pinned
  by `tests/test_repository_structure.py`. Differential by Claude on the live DB: 29 GET routes (market,
  finance, investments, CFDI, retentions, dashboard, macro) identical except `configured` on news/Telegram,
  explained by the base worktree having no `.env` (environment, not code). Pytest 1,080 passed. Risk: none.
- L14 (2026-12-18): B3.3 by Neon: finance request rates as `Decimal` (F8), SAT XML parsed with defusedxml
  (F9; billion-laughs, XXE and UTF-16 DOCTYPE rejected), `*` CORS refused outside tests (F11), 7 silent
  `except Exception` narrowed or logged, `mypy api` clean and in CI. Claude: ruff, mypy, pytest 1,093
  passed. Not checked: whether the live `.env` CORS list holds `*` (reading `.env` was not allowed); if it
  does, the API refuses to start after merge. Risk: item 2 (XML parser and CORS guard).
- L15 (2026-12-18): independent Neon verifier on B3.3 (item 2): no blockers; defusedxml parsing identical on
  all fixtures, attacks rejected with the same 422; CORS guard and Decimal shapes as specified. Advisory fixed:
  Telegram `retry_after` now also catches `OverflowError`. CI green on #53-#60.
- L16 (2026-12-18): B3.4 by Neon: `ops/finance_bot.py` 669 → 245 (CLI + polling) over pure
  `finance_bot_parsing.py`/`finance_bot_replies.py` and `finance_bot_handlers.py`; `api/routers/finance.py`
  → `api/routers/finance/` package (7 modules) over `api/services/finance.py`; dashboard router split into
  market/system routers over `api/services/dashboard.py`. Differential by Claude on the live DB: 18 routes
  identical (incl. 404 and 422 cases). Ruff, mypy (41 files) clean; pytest 1,095 passed. Risk: none.
- L17 (2026-12-18): B3.5 inline: Actions bumps from #10 (checkout/setup-python/setup-node v7); npm bumps from
  #9 except TypeScript (stays ~6.0.2: typescript-eslint 8.71.1 requires TypeScript < 6.1, which is why #9's
  CI failed) and `@types/node` kept on 24 to match Node 24. Lint clean, Vitest 193 passed, build OK (main
  chunk 979 → 1,026 kB; B4.2). #11 (Python: scikit-learn 1.9, transformers 5, torch 2.14) is folded into
  B1.1 because it needs the `.joblib` model differential on a fresh 3.14 venv. Risk: item 5 (dependencies).
- L18 (2026-12-18): B4.1 by Neon: TanStack Query v5 (`lib/queryClient.ts`, `lib/queryKeys.ts`), every
  fetch hook migrated with abort on unmount (axios `signal`), writes via `useMutation` + invalidation,
  Telegram rule toggles optimistic with rollback; per-second clocks moved to leaf `<Countdown>` /
  `<RelativeTime>`. Claude fixed one timing-dependent test (stale-month summary now waits for query state).
  Lint clean, Vitest 197 passed, build OK (main chunk 1,065 kB until B4.2). Risk: item 5 (new dependency).
- L19 (2026-12-18): smoke check of the live UI (B4.1 build) by the browser agent: all 8 pages render, no
  console errors; Finanzas is sparse only because December has no transactions (7 requests, all 200).
- L20 (2026-12-18): B4.2 by Neon: every route lazy, SlicedWaves lazy and paused when the tab is hidden or
  reduced motion is on, one `useReducedMotion` hook (StaggeredMenu, MagicBento and friends skip
  animations), react vendor chunk. Main chunk 1,065 kB → 252 kB (84 kB gzip). Claude: lint clean, Vitest
  202 passed, build OK. Risk: none.
- L21 (2026-12-18): B4.3 by Neon: MarketsPage 2,243 → 359 lines (panels in `markets-detail/components/`,
  `types.ts`, `format.ts`, `useMarketsRiskDraft.ts`), HomeCards → one file per card behind an index,
  TelegramPage → sections, MagicBento 1,442 → 173 + `magic-bento/`; no UI file over 400 lines. Same
  exports and DOM. Claude: lint clean, Vitest 202 passed, build OK. Risk: none.
- L22 (2026-12-18): B5.1 by Neon: Mercados tabs in plain Spanish with "¿Qué significa?" hints, model /
  feature set / labeling ids mapped to plain labels (fallback "Modelo propio") with raw ids only under
  "Detalles técnicos"; operational alert messages in Spanish (`api/services/alerts.py`); Telegram rules
  without raw ids; tooltips for accounting terms. Claude: ruff, pytest 1,096 passed, lint, Vitest 205
  passed, build OK; spot-checked copy (no voseo, no advice wording). Risk: none.
- L23 (2026-12-18): B5.2 by Neon: `DataBadge` (source, "Actualizado hace…", "Desactualizado"); model age
  (stale > 30 d) and prediction age (> 3 d) on Mercados; heatmap as-of and a legend note for tiles without
  change; news grouped by normalized headline with original links only (Finnhub API URLs dropped) and a
  sentiment explanation; Telegram notifications grouped by day and alert. Additive API fields only, no
  migration. Claude made the AppShell lazy-route waits 5 s (they timed out under a loaded full run, also on
  the base). Ruff, mypy, pytest 1,099 passed; lint, Vitest 214 passed twice, build OK. Risk: none.
- L24 (2026-12-18): B5.3 by Neon: empty states in Finanzas, Inversiones and Inicio lead with their action
  button (opens/focuses the existing form); a year without an imported constancia shows the neutral
  "Aún no importas la constancia de <año>." (red kept for real mismatches); banner when the latest
  operation is older than 45 days. Claude: lint clean, Vitest 224 passed, build OK. Risk: none.
- L25 (2026-12-18): Antigravity Neon quota exhausted (resets ~2.5 h); the user chose "Use Claude agents".
  B5.4 by a Claude Sonnet writer: per-field errors with `aria-invalid`/`aria-describedby` and focus on the
  first invalid field, server `detail` (422 `loc` mapped to fields), toast "Eliminado" + "Deshacer" instead
  of `window.confirm` (the soft-delete PUT is sent when the toast expires), last category/account
  remembered (ids only), multi-file drag-and-drop XML import with per-file results. Claude removed the now
  unused `XmlImportForm.tsx`. Lint clean, Vitest 235 passed, build OK. Risk: none.
- L26 (2026-12-18): B5.5 by a Claude Sonnet writer: shared `focus-ring` and `touch-target` utilities
  (44×44 hit areas), global reduced-motion CSS (theme view transition included), platform-aware "⌘ K" /
  "Ctrl K", heatmap treemap as one tab stop with arrows/Home/End, axe checks for the 8 pages in Vitest
  (`axe-core`, `vitest-axe`; color-contrast off because jsdom cannot compute it); the one violation found
  (`aria-prohibited-attr` on tooltip triggers) fixed with `role="img"`. Lint clean, Vitest 251 passed, build
  OK. `npm audit` lists 3 transitive advisories (cross-spawn, semver, zod) that the base branch already
  reported. Risk: item 5 (dev dependencies).
- L27 (2026-12-18): user: "Use uv in user space". B1.1 inline: uv 0.14.0 in `~/.local/bin`, CPython 3.14.11
  via `uv python install`; a separate `.venv-3.14` (live `.venv` untouched) with the #11 bumps (fastapi
  0.143, scikit-learn 1.9.1, numpy 2.5.4, pandas 3.0.6, torch 2.14.1, transformers 5.19.0 …). Ruff, mypy
  and pytest 1,099 passed on both 3.12 and 3.14 after one fix: FastAPI 0.143 keeps included routers nested
  in `app.routes`, so the route-table test reads the OpenAPI schema (49 routes, same set on both).
  Differentials on the live DB (read-only): 31 API routes identical; all 413 `models/*.joblib` give
  identical probabilities (max delta 1e-12, no class change). sklearn warns about 1.8-pickled models on
  load (70,839 warnings, no output change) until the weekly retrain regenerates them. `.venv*/` is now
  in the tracked `.gitignore` (it was only in `.git/info/exclude`). Risk: item 5 (runtime and dependencies).
- L28 (2026-12-18): user: "Yes, build it". B5.6 by a Claude Sonnet writer: "Requiere atención" card on Inicio
  from existing endpoints only (`buildAttentionItems` is pure): failed jobs from `job_failure`
  notifications (`/api/system/jobs` has no failure field), late daily/weekly jobs, stale crypto (> 1 d),
  news (> 1 d) and predictions (> 2 d), missing Gemini/Telegram/Finnhub configuration, previous-year
  constancia not imported (info before Feb 1, warning after); failed sources listed as "No se pudo
  revisar"; calm state only when every source answered. Lint clean, Vitest 261 passed, build OK. Live
  check (browser agent): card renders with 2 real items (crypto prices and predictions stale, caused by
  the broken daily cycle that #53/#54 fix), 10 requests all 200, no console errors. Risk: none.
- Next: the user merges #53-#73; after merge, recreate `.venv` on 3.14 and restart the units. B1.1 waits for the user (Python 3.14 needs sudo or a user-space install).
