# CLAUDE.md — Faro

Single entry point for AI coding agents. Read it fully before touching
anything. Last full update: **2026-12-26** (native Windows runtime, backend and frontend map, pending list). If it disagrees with the code, trust the
code and fix this file. The repo is **public**: never put personal data, secrets or private documents
in it (see section 3).

## 1. What this is

Faro is a personal finance + stock-market decision app for **one user (Mexico)**. Goals, in
the user's words: (1) follow personal finances precisely, (2) analyze the market, (3) diversify into
ETFs, FIBRAs, crypto and other assets, **everything in order with the SAT**. Two mostly independent
halves share one FastAPI backend, one PostgreSQL database and one React frontend:

1. **Market intelligence** — price collection, ML pipeline (features, training, inference, backtesting,
   paper trading), third-party data (analyst consensus, news sentiment, macro, market overview, heatmap)
   for the S&P 100 + selected crypto and market/index universes (`config/universe.*.json`; `universe.etf_fibra.json` is a general price-only catalog, held funds stay in `private/universe.funds.json`), plus Google
   Gemini integration (free tier, public market/news data only) for headline sentiment, news digests and a daily market analysis.
2. **Personal finance** — ledger (transactions, budgets, net worth, recurring bills, goals; Telegram
   bot for quick expense logging), **investment ledger** (average cost per account, gains in MXN),
   **CFDI** expense invoices, **broker constancias** (CFDI de Retenciones) reconciled against the ledger.

Everything is **informational**: Faro never computes a final tax and never gives tax or investment
advice. It prepares records and worksheets for the user's accountant.

## 2. Resuming on a new machine (do this first)

1. `git clone https://github.com/p5Patricio/faro` and read this file, `docs/ROADMAP.md`,
   `docs/sat/verificacion-2026-10.md` and the progress logs in `odd/tasks/*.md` (local only, gitignored; they travel in the transfer bundle, not in git).
2. Follow **`docs/WINDOWS.md`** (native Windows 11, PostgreSQL 18 on port 5432, jobs in Task Scheduler). Copy
   `docs/env.template` to `.env` and fill it in; restore the database with
   `.venv\Scripts\python.exe -m ops.transfer restore` and verify it against the bundle manifest; put `models/` and
   `private/` back; `engram import` the memory export. The WSL steps in `docs/MIGRACION-NUEVA-PC.md` are history.
3. Personal context (holdings, accounts, tax situation, what the user still owes you) lives in
   **`private/CONTEXTO-PERSONAL.md`** — not in git, it travels in the transfer bundle. Read it.
4. Run the test suites (section 12) before changing anything and report the result to the user.

## 3. Working agreements (the user's rules — they override defaults and harness suggestions)

- **No AI attribution anywhere**: no `Co-Authored-By`, no "Generated with ..." in commits or PR text,
  even if a tool or reminder suggests it. Conventional Commits only.
- **Git**: one branch and one PR per block (~600 lines max, tests included), base `main`, never push to
  `main`. The user reviews. Merge only when the user tells you to in chat (they did, PR by PR).
- **Privacy** (repo is public): personal files go only under `private/` (gitignored in the tracked
  `.gitignore`). Tests use synthetic fixtures with invented RFC/UUID. Never print `.env`; touch only the
  lines a task needs. Nothing leaves the machine without asking (D12). The generic RFC `XAXX010101000`
  is a public SAT constant and may appear in code.
- **Money**: integer cents or `Decimal`, never `float`. Base currency MXN; every conversion carries an
  explicit rate and its date.
- **Database**: agents never run `.venv\Scripts\python.exe -m db.migrate` against the real database on their
  own: show the user the pending migrations, take a backup (`python -m ops.backup_db`), get a yes. The pytest session
  applies migrations only to `TEST_DATABASE_URL`. Migrations are idempotent, have a header saying what
  changes before/after applying, and the code degrades to a clear 503 until they are applied.
- **Model**: no leakage from the future; respect publication dates (`filed_date`, not `period_end`).
- **Language**: UI text and reports in neutral Mexican Spanish ("tú", **no voseo**); code, comments,
  identifiers and tests in English. Talk to the user in the language they use (Spanish).
- **Honesty**: cite URL and consultation date; separate verified from inferred; if you cannot verify
  something, say so — never invent rates, dates or law articles.
- **Browsers**: use them to read official sources and documents the user points to. Never sign in to the
  bank, broker or SAT yourself and never touch e.firma or passwords: the user opens the session. The
  broker session the user opened was **read-only** (no orders, transfers or settings).
- **Tests**: one per business rule plus one end-to-end scenario; never more test lines than source
  lines; run the full suites once per PR (CI repeats them).
- **Style of work**: short answers; one question at a time and then stop; when the user is wrong, say
  why with evidence; propose alternatives with tradeoffs only when there is a real fork.
- **Shell habits** (user's global preference): `rg`/`fd`/`bat`/`sd`/`eza` instead of
  `grep`/`find`/`cat`/`sed`/`ls`. Prefer the dedicated Read/Grep/Glob tools when available.
- **Workflow (ODD)**: substantial work gets `odd/tasks/<feature>.md` (local only: `odd/` is gitignored because the logs hold personal context; objective, scope, checklist,
  progress) mirrored in Engram under topic `odd/<feature>/tasks`; work inline and use a subagent only
  for a large, independent track; TDD is off by default; verify before checking items off.

## 4. Architecture map

| Layer | Path | Notes |
|---|---|---|
| API | `api/main.py`, `api/dependencies.py`, `api/schemas.py`, `api/errors.py` | Thin app factory/wiring (`api/main.py`): middleware (CORS, TrustedHost, fixed-window rate limiter), lifespan pool hooks, and router registration with backward-compatible re-exports. `api/dependencies.py` owns `APP_CONFIG`, the PostgreSQL pool lifecycle, `get_repository`, and `get_app_config`. `api/schemas.py` holds shared Pydantic request/response models. `api/errors.py` provides `database_unavailable()` (503) and `log_repo_error()`. |
| API routers | `api/routers/health.py`, `market_data.py`, `predictions.py`, `backtests.py`, `paper_trading.py`, `risk_profile.py` | HTTP-only domain routers split out of `api/main.py`: root & `/api/health`, `/api/assets` / `/api/universe` / `/api/prices/{ticker}` / `/api/analysis/{ticker}`, `/api/predictions/{ticker}` / `/api/feedback/{ticker}` / `/api/alerts/{ticker}`, `/api/backtests/{ticker}` / `/api/analyst-consensus/{ticker}`, `/api/paper-trading/{ticker}` / `/api/paper-trading-runs/{ticker}`, and `GET`/`PUT /api/risk-profile`. No synthetic/demo fallback: 503 via `api/errors.py`, 404 for unknown tickers. |
| API services | `api/services/` (`formatting.py`, `risk_profile.py`, `predictions.py`, `alerts.py`, `backtests.py`, `paper_trading.py`, `finance.py`, `dashboard.py`) | Pure domain formatting, alert evaluation, risk-profile normalization/application, paper-trading persistence orchestration (repository passed in), personal-finance validation/summary composition, and dashboard schedule/response builders. No FastAPI imports. |
| API | `api/routers/dashboard.py` (`dashboard_common.py`, `dashboard_market.py`, `dashboard_system.py`) | Summary endpoints for the home dashboard and system status at `/api`: `/api/dashboard/signals` (promising/discard ranking), `/api/dashboard/crypto` (price series + sparklines), `/api/news` (recent headlines + sentiment), `/api/system/jobs` (scheduled job status and next runs), `/api/telegram/status` and `PUT /api/telegram/rules/{rule_id}` (toggle notification rules). Split into sibling routers over pure `api/services/dashboard.py`; `dashboard.py` re-exports `router` and shared symbols. **No demo fallback**; 503 in clear text when the DB is down. |
| API | `api/routers/ai.py`, `local_news.py` | `/api/ai`: `GET /status` (whether `GEMINI_API_KEY` is configured and each model's daily usage against its Pacific-time budget window), `GET /news-digest`, `GET /daily-analysis`, `GET /scorecard` (past analyses vs later prices, `brain/llm/scorecard.py`, nothing stored) and `GET`/`POST`/`DELETE /local-news` (on-demand local AI). 503 until `0019`. |
| API | `api/routers/finance/` (`__init__.py`, `common.py`, `transactions.py`, `budgets.py`, `net_worth.py`, `recurring_bills.py`, `goals.py`, `summary.py`, `suggestions.py`) | Personal ledger at `/api/finance`, split by sub-domain over pure `api/services/finance.py` and request models in `api/schemas.py`. `__init__.py` re-exports `router`, `_today`, and `Finance*Payload` models. **No demo fallback**; 503 in clear text when the DB is down. |
| API | `api/routers/finance/categorization.py` | Local, rule-based auto-categorization (no LLM) at `/api/finance`: `GET`/`PUT /category-rules` (PUT teaches a learned rule, priority 10, and applies rules), `POST /categorize?month=` (only uncategorized income/expense rows, never overwrites a user category), `GET /trend?months=&end=` (income vs expense per month). Pure matching in `brain/finance/categorize.py`; repository mixin `collector/repositories/finance_categorization.py`. Seed rules (priority 100) come from migration 0021; 503 until it is applied. `GET /summary` also returns `monthly_summary.uncategorized_count`. |
| API | `api/routers/finance/insights.py` | What-ifs at `/api/finance`, nothing stored: `POST /crisis` (months the money lasts, pure `brain/finance/stress.py`), `POST /compound` (growth with monthly contributions, fee and inflation, needs no database, pure `brain/finance/compound.py`; UI in Dinero → Inversiones), `POST /fiscal-discrepancy` (yearly outflows vs the declared income typed by the user, LISR art. 91, `brain/finance/discrepancy.py`; never concludes that a discrepancy exists) and `GET /personal-inflation` (repeated products across CFDI, `brain/finance/personal_inflation.py`; importing an old XML again completes its missing quantities). |
| API | `api/routers/finance/taxes.py` | `GET /api/finance/tax-calendar` (dated events of `config/tax/calendario-*.yaml`) and `POST /api/finance/deductions` (invoices against the LISR art. 151 cap; the income is typed, never stored). Loader `brain/finance/tax_config.py`, math `brain/finance/deductions.py`. UI: Finanzas → Impuestos. |
| API | `api/routers/cfdi.py` | CFDI 4.0 expense invoices at `/api/finance/cfdi` (`PUT` XML as text, idempotent by stamp UUID; `GET ?year=` with personal-deduction hints by `UsoCFDI`). Parser `brain/finance/cfdi.py` is stdlib-only, refuses DOCTYPE. Labels verified against the official catalog `config/sat/cat-cfdi-4.json`. 503 until `0017`. Hints only. |
| API | `api/routers/investments.py` | Investment ledger at `/api/investments` (accounts, idempotent operations, positions, yearly worksheet JSON/CSV). Math in pure `brain/investments/ledger.py`: **average cost per account**, MXN with dated FX, commissions + IVA added to the cost (LISR art. 129). 503 until `0016`. No INPC cost update. `GET /positions` also returns `market` per position and a `valuation` total: last close x `MXN=X` in pure `brain/investments/market_value.py` (funds and debt have no price feed: they use the typed price, next row). A split never recorded is detected by comparing the price paid with the split-restated close and reported as `split_pending` instead of valued. |
| Investments | `brain/investments/performance.py` | `GET /api/investments/performance`: XIRR in MXN (yearly rate only after one year), the same flows in `^GSPC` and `^MXX`, and allocation by type, currency and symbol. `PUT /api/investments/manual-prices` stores typed prices of funds and debt (valid 100 days; `market.ticker` is null when one is used). 503 on save until `0025`. `parts` repeats the comparison for each part of the saved plan (`performance_by_part`), with what the plan does not mention apart. |
| Investments | `brain/investments/plan.py` | `GET`/`PUT /api/investments/plan`: the user's target mix (indexed or patrimonial part per instrument), against the real positions, and how to split new money by **buying only**, in whole units and with the broker's commission inside the amount. A planned holding without a reliable value stops the split. Migration `0026` (503 until applied). UI `PlanPanel.tsx` in Dinero → Inversiones. |
| API | `api/routers/retentions.py` | CFDI de Retenciones 2.0 at `/api/investments/retentions` (broker constancias: interest, dividends, sale of shares; `PUT` XML, `GET ?year=` → documents + reconciliation vs ledger + warnings, e.g. issued to the generic RFC). Pure parser/`reconcile_year` in `brain/investments/retenciones.py`. 503 until `0018`. |
| API | `api/routers/simulator.py` | Hypothetical portfolios at `/api/simulator` (portfolios, buys/sells with past dates, daily value in MXN vs the same money in `^GSPC` and `^MXX`). Prices are always the real close of the trade date (`MXN=X` for USD tickers); pure replay in `brain/simulator/valuation.py`, possible range from past returns in `projection.py`, repository `collector/simulator_repository.py`. Never touches the real ledger. 503 until `0022`. |
| Simulator | `brain/simulator/dosing.py` | `POST /api/simulator/dosing`, nothing stored: investing at once against month by month (`lump`), or investing income as it arrives against saving it (`income`), over **every** stored start date. Broker costs and reinvested dividends included; the waiting cash earns what the user types (0% by default). UI `DosingPanel.tsx` in Mercados → Simulador. |
| API | `api/routers/bot_lab.py` | Bot lab at `/api/bot-lab`: `GET /costs` (yearly cost of buying at each broker from Mexico) and `POST /run` (rule-based bots over stored closes vs buying and holding the same tickers). Stateless, no migration, never sends orders. Broker rates with sources and `VERIFIED_ON` in `brain/trading_costs.py`; engine in `brain/botlab/engine.py` (decides with closes before the day, fills at that day's close, long only). Research: `docs/research/bots-de-trading-y-brokers-api.md`. |
| API | `api/routers/journal.py` | Decision journal at `/api/journal` (`GET`/`POST /decisions`, `DELETE` only on the day it was written; the server sets the day, no edits). Pure scoring in `brain/journal.py`: at 30, 90 and 365 days a decision is right when it beat its index (`^GSPC` for USD, `^MXX` for MXN), next to the model signal of that day. Repository `collector/journal_repository.py`. UI at `/mercados/diario`. 503 until `0024`. |
| Company card | `brain/company_card.py`, `api/routers/company.py`, `collector/company_repository.py` | `GET /api/company/{ticker}` for the S&P 100: P/E over the last twelve months (stored market value / net income, so splits cannot distort it), EPS growth inside one annual report, payback years, quality and price against sector medians, traits. SEC trap: some rows labelled `FY` hold only the fourth quarter (ACN, EMR, HON, ABBV); `last_twelve_months` and `repair_annual` handle it. UI: `CompanyPanel.tsx`, tab Empresa in Mercados → Señales. |
| Country table | `collector/run_country_job.py`, `collector/country_catalog.py`, `collector/providers/imf_provider.py` | `GET /api/macro/countries`: IMF yearly figures of the 16 countries with an ETF in the guide, no ranking. Weekly step that downloads only a new IMF edition. The IMF answers 403 to unknown client names: keep the default of `requests`. Migration `0027` (503 until applied; applied on the live DB 2026-12-28). UI `macro/CountriesPanel.tsx`. |
| ETF guide | `brain/etf_guide.py`, `config/etf_guide.json` | `GET /api/etf-guide`: index, expense ratio with its source, holdings (futures are flagged) and days traded in Mexico for every ETF of `universe.etf_fibra.json` (a test keeps both files in step). Typed reference data with one `verified_on` date; no database. UI at `/mercados/etfs`. |
| API | `api/routers/heatmap.py`, `markets.py`, `macro.py` | `/api/heatmap?market=us\|mx\|ca` (real market caps), `/api/markets/overview` (Panorama), `/api/macro/overview` (`data_sufficient:false` + reason when data is missing). None serve synthetic data: 503 via `api/errors.py` when the database is unavailable. |
| DB | `db/migrations/*.sql` | Hand-written SQL `0001`–`0027` (next: **0028**), applied by `.venv/bin/python -m db.migrate` (checksummed in `schema_migrations`; CRLF-insensitive; `.gitattributes` keeps `*.sql` LF). `0019_llm.sql` creates `llm_calls` and `llm_outputs` and **is applied on the live DB** (checked read-only 2026-11-29). `0023_asset_dividends.sql` (dividend history per share, filled weekly by `collector.run_dividend_job`; trailing 12-month yield on the Simulador valuation card) is applied too, as are `0024` and `0025` (2026-12-26) and `0026_investment_plan.sql` (2026-12-28). |
| DB access | `collector/local_repository.py` + `collector/repositories/` (+ `investment_`, `cfdi_`, `retention_`, `macro_`, `news_repository.py`, `dashboard_`, `journal_`, `simulator_repository.py`, `brain/llm/repository.py`) | Thin `psycopg3` facade (`local_repository.py`) composing `collector/repositories/base.py` and domain mixins (`market_data.py`, `fundamentals.py`, `models.py`, `paper_trading.py`, `risk_profiles.py`, `notifications.py`, `ingestion.py`, `finance_ledger.py`, `finance_planning.py`, `finance_recurring_bills.py`, `finance_categorization.py`), with `psycopg.sql` composition and whitelisted order directions (`validate_order_direction`). Time series follow **restatement-is-a-new-row**: never overwrite history; read the latest with `ORDER BY ... DESC LIMIT 1`. |
| Data collection | `collector/providers/` | `yfinance`, `binance`, `stooq` (**broken**), `fred`, `banxico`, `finnhub_news`, `sec_edgar_client`; shared `PriceProvider` protocol (`base.py`) and `registry.py`. |
| LLM | `brain/llm/` | Google AI Studio client wrapper (`client.py`), daily Pacific-time budgets and RPM pacing (`config.py`: daily analysis `gemini-helium` then `gemini-4-hydrogen` then `gemini-3.8-flash`, digest `gemini-3.5-flash-lite`, decisions `gemini-decision-2`, embedding `gemini-embedding-2`), repository (`repository.py`), and hourly headline sentiment scoring with `gemini-decision-2` (`sentiment.py`). Free tier, public data only (D12: personal finances/CFDI/portfolio never sent). |
| Local AI | `brain/local_ai.py` | On-demand model through Ollama at 127.0.0.1 only (default `gemma4:12b-it-qat`, `FARO_LOCAL_AI_MODEL`). Never scheduled: the user starts it with a button. `JobRunner` checks free RAM, graphics memory and card use, runs one task at a time, and always unloads the model and stops the Ollama it started. Private finances may go through here, never through `brain/llm/`. First use: `/api/finance/category-suggestions` (`brain/finance/suggestions.py`), where the user confirms each merchant and `PUT /category-rules` saves it. Second use: `/api/ai/local-news` (Ajustes), a backup that scores pending headlines when Gemini has no quota left. |
| ML | `brain/` | `features.py` (sets `technical_v2`, `fundamental_v1`, `technical_alpha_v1`, `sentiment_v1`, composed with `compose_feature_set`), `models.py` (walk-forward with `embargo_rows`), `backtesting.py` (real `buy_and_hold` baseline, per-stride Sharpe), `inference_job.py`, `promotion.py`, `portfolio_risk.py`. Trained models are `.joblib` files in `models/` (**outside git**); `model_runs.artifact_uri` stores relative paths. |
| Finance math | `brain/finance/` | `analytics.py`, `currency.py` (FX/cents rules), `liquidity.py`, `recurrence.py`, `cfdi.py`, `categorize.py`, `suggestions.py`, `stress.py`, `compound.py`, `discrepancy.py`, `personal_inflation.py`, `tax_config.py`, `deductions.py`, `statements/` (bank PDF parsers). |
| Tax data | `config/tax/2025.yaml`, `2026.yaml`, `calendario-2026.yaml`, `calendario-2027.yaml`; `config/sat/cat-cfdi-4.json` | Parameters with `status` (`verificado` carries `evidence` + `verified_on`), calendar with `checked`. Read by `brain/finance/tax_config.py`. |
| Ops | `ops/` | `backup_db.py` (dump + JSON export; encrypted `.tar.gpg` with AES-256 via gpg when `FARO_BACKUP_PASSPHRASE` is set; keep 14), `ingest_news.py` (hourly Finnhub news ingestion + Gemini Decision 2 sentiment scoring), `emergency_envelope.py` (one encrypted page for the family with accounts, positions, debts and bills; no passwords; notes in `private/notas-emergencia.md`; run by hand), `transfer.py` (verified DB manifest/verify/restore), `import_bank_statement.py` (BBVA nómina PDF statements into a finance space: `python -m ops.import_bank_statement --bank bbva-nomina --space familia --account-name ... [--create-account] [--apply] *.pdf`; dry run by default, parser in `brain/finance/statements/`, never overwrites stored rows), `run_local_scheduler.py`, `retrain_batched.py`, `finance_bot.py` (`finance_bot_replies.py`, `finance_bot_parsing.py`, `finance_bot_handlers.py`, `finance_bot.py` CLI/wiring/re-exports) + Telegram modules, notification rules/dispatch. |
| Ops (Windows) | `ops/windows_tasks.py` | Current runtime: registers the eight jobs and the two services in Task Scheduler, folder `\Faro\`. Guide: `docs/WINDOWS.md`. |
| Ops (retired WSL runtime) | `ops/linux/` | systemd units and bootstrap scripts from the WSL setup used until 2026-12. Not in use; do not run or extend them. |
| Frontend shell | `ui/src/App.tsx`, `ui/src/app/` | Lazy routes inside `AppShell.tsx` (navigation, light/dark theme, finance space selector, `CommandPalette.tsx`). `navigation.ts` is the single source of the four sections and their tabs, and redirects the old URLs: Inicio `/`, Dinero `/dinero`, Mercados `/mercados`, Ajustes `/ajustes`. Spaces other than the personal one show money only (`RequirePersonalSpace.tsx`). |
| Frontend pages | `ui/src/features/` | Inicio (`home/HomePage.tsx`); Dinero: Finanzas (`finance/FinanceDashboard.tsx`), Inversiones (`investments/InvestmentsDashboard.tsx`); Mercados: Señales (`markets-detail/MarketsPage.tsx`), Panorama (`markets/MarketsOverview.tsx`), Macro (`macro/MacroPage.tsx`, with the TradingView economic calendar), Mapa de calor (`heatmap/HeatmapPage.tsx`), Buscador (`screener/ScreenerPage.tsx`), ETFs (`etf-guide/EtfGuidePage.tsx`), Simulador (`simulator/SimulatorPage.tsx`), Bots (`bot-lab/BotLabPage.tsx`), Diario (`journal/JournalPage.tsx`); Ajustes (`settings/SettingsPage.tsx`: AI usage, scheduled jobs, local news, and Telegram from `telegram/TelegramPage.tsx`). |
| Frontend shared | `ui/src/components/`, `ui/src/lib/` | `components/ui/` (Panel, EmptyState, MissingData, Skeleton, Toast...), `components/charts/` (Rosen Charts), `FinancialChart.tsx` (TradingView candlesticks). Server data goes through TanStack Query: `lib/queryClient.ts` (60 s stale time, one retry, never on 4xx), keys in `lib/queryKeys.ts`, error text with `lib/apiError.ts`. |
| TradingView widgets | `ui/src/components/TradingViewFrame.tsx` | The only way to embed one: a plain cross-origin iframe, so no TradingView script runs next to private data. Display only: their terms forbid feeding the model, signals or database with this data, and the attribution must stay. Not in Dinero (TradingView sees the symbol and the IP). BMV symbols are refused: use BIVA (`BIVA:FUNO/11`, heatmap `FTBIVA`); the heatmap shows the S&P 500, with no warning, for a market it cannot serve. |
| Frontend | `ui/src/lib/apiBase.ts` | Single source of `API_BASE_URL` (`VITE_API_BASE_URL`, default `http://localhost:8000/api`). |
| Docs | `docs/` | `ROADMAP.md` (blocks B1–B27), `audit/` (30 findings), `research/analisis-de-brechas.md`, `sat/` (Mexico tax research, `verificacion-2026-10.md` = verified parameters + accountant questions), `MIGRACION-NUEVA-PC.md`, `env.template`. `odd/tasks/*.md` = per-feature plans and progress logs. Historical docs live in `docs/archive/`. |

## 5. Running it locally

**The current install runs on native Windows** (Task Scheduler folder `\Faro\`, PostgreSQL on port 5432): follow
`docs/WINDOWS.md`, and read `.venv/bin/python` in this file as `.venv\Scripts\python.exe`. API on
`127.0.0.1:47318`, page on `127.0.0.1:47319`. After changing code, restart `faro-api` and `faro-ui` there.
WSL is retired: `ops/linux/` stays in the repo only as history. Job times and commands are in `docs/WINDOWS.md`.

- **Backups**: `ops/backup_db.py` creates `faro-<timestamp>.tar.gpg` encrypted with gpg (AES-256) when `FARO_BACKUP_PASSPHRASE` is set in `.env`, landing in `FARO_BACKUP_DIR` (`C:\Respaldos\Faro`, mirrored to an off-disk copy).
- **Ad hoc dev**: `.venv\Scripts\uvicorn.exe api.main:app --reload` + `npm run dev` in `ui/` (port 5173).

## 6. Decisions taken (and why)

| Date | Decision | Why |
|---|---|---|
| 2026-08 | Supabase removed; local PostgreSQL only; models as local `.joblib` | Single local operator, no auth, D12 "nothing leaves the machine" |
| 2026-09 | Ledger **average cost per account** (as each broker computes it), not global per issuer | Each constancia can be reconciled line by line; the accountant may prefer another criterion (open) |
| 2026-10 | Commission + IVA go in `fee_cents` and **add to the cost** | LISR art. 129 adds them to the acquisition cost; GBM's displayed average cost excludes them |
| 2026-10 | INPC cost update **not applied** | Needs a verified series (Banxico SIE `SP1`, needs `BANXICO_TOKEN`) |
| 2026-10 | Tax parameters verified against official full texts; every `verificado` carries the quoted article | Phase 3 had only search snippets; see `docs/sat/verificacion-2026-10.md` |
| 2026-10 | Stock losses carry forward **10 years** (art. 129); FIBRA retention is creditable (art. 188 V); foreign dividends pay a definitive 10 % by the 17th of the next month (art. 142 V); bank payments due on a Friday move to the next business day (CFF 12); FX rule: acquisition rate first, else DOF rate of the previous day (CFF 20) | Read in the official texts |
| 2026-10 | Retention reconciliation compares dividends on `MontoTotOperacion` (paid), not the grossed-up `MontDivAcumNal` (×1.4286, art. 140) | The accumulable amount can never match the ledger |
| 2026-10 | Monthly interest is booked **nominal** from statements; the constancia reports **real** interest (lower) | Reconcile when the annual constancia exists; shown separately |
| 2026-10 | `c_UsoCFDI` restricts which receiver regimes may use each use (`regimen_receptor` in the catalog) | Check it before telling the user which use to request on an invoice |
| 2026-10 | Migration checksums ignore CRLF; `.gitattributes` forces `*.sql` LF | `core.autocrlf=true` on Windows made `db.migrate` refuse every migration |
| 2026-10 | Scheduled tasks hardened (run if missed, run on battery) and daily backup at 21:00 | Daily/weekly cycles had been silently refused for weeks (0x800710E0) |
| 2026-10 | `/api/predictions` NaN → `null` (PR #29) | Un-evaluated predictions returned NaN → 500, which the browser reported as CORS |
| 2026-10 | `private/` ignored in the **tracked** `.gitignore` | The old rule lived in `.git/info/exclude`, which a clone does not have |
| 2026-10 | Market value of positions: **mix** of A (Yahoo for listed tickers, USD→MXN with `MXN=X`) and B (manual price for funds without a public feed) | Decided with the user; A and B implemented 2026-12 |
| 2026-10 | Machine move via a verified bundle (`ops/linux/prepare_transfer.sh`, ported from the removed script), `.env` carried by hand, nothing uploaded | Public repo; personal data; DB dump (178 MB) exceeds GitHub limits |
| 2026-11 | Move runtime to WSL (Ubuntu-24.04) with systemd user units (PR #38) | The reason is **not recorded in the repo**. Context: in 2026-10 the Windows tasks had been refused for weeks (0x800710E0) and the user asked to stop console windows from appearing. `Persistent=true` timers give catch-up after downtime |
| 2026-11 | Backups encrypted with gpg AES-256 (`FARO_BACKUP_PASSPHRASE`) before reaching `FARO_BACKUP_DIR` (PR #38) | The folder is mirrored to an off-disk copy and the dumps hold personal financial records; reason inferred from the setup, not quoted from the user |
| 2026-11 | Full visual redesign: AppShell, light theme, Rosen Charts, Tabler icons, home dashboard, Telegram page (PRs #31–#42) | User request (L1/L3/L7 in `odd/tasks/ui-redesign.md`): home dashboard summary, SplitText greeting, Magic Bento, light/dark SquishSwitch with circular transition, side menu, full-width responsive space, standardized icons with tooltips, premium charts |
| 2026-11 | Gemini integration: public data only on AI Studio free tier, daily budget guards, migration 0019, hourly sentiment (PRs #43–#44) | Free-tier terms allow human review, so D12 strictly forbids personal data; daily Pacific-time budgets, RPM pacing, and Postgres audit (`llm_calls`, `llm_outputs`) prevent quota overruns; Gemini Decision 1 scores news hourly |

## 7. Tools used (and their quirks)

- **Runtime**: Python 3.14 (`.venv/bin/python`), Node 24, Vite 8 (Rolldown), React + TypeScript + Tailwind,
  PostgreSQL **18.4** local (CI uses 18), FastAPI + psycopg3, pandas/scikit-learn.
- **Quality**: pytest, ruff, ESLint, Vitest + Testing Library, GitHub Actions (backend tests after
  `db.migrate`; UI lint, Vitest and build), Dependabot (open PRs in section 9).
- **Agent tooling**: Claude Code (desktop), Engram memory (`engram export/import`), CodeGraph
  (`.codegraph/`, ignored; `codegraph init`), `gh` CLI. Browsers: the in-app browser and
  *Claude in Chrome*, which on this machine drives **Microsoft Edge**.
- **Ad hoc**: poppler `pdftotext` (use `-raw` for GBM statements;
  `-layout` misaligns columns), `xlrd` (read the SAT `.xls` catalog; not in `requirements.txt`).
- **Official sources that worked**: diputados.gob.mx PDFs (LISR, CFF, LIF; LIF 2025 is under
  `LeyesBiblio/abro/lif_2025/`), inegi.org.mx (UMA, INPC pages), banxico.org.mx, federalreserve.gov,
  stats.gov.cn, SAT Anexo 20 `catCFDI_V_4_*.xls`. `dof.gob.mx` refused the in-app browser.

## 8. Gotchas

- A migration file in `db/migrations/` does **not** mean it is applied to the real DB.
  `db.migrate --dry-run` still creates `schema_migrations` if it does not exist.
- `pytest` needs `APP_ENV=test` (`tests/conftest.py` sets it with `setdefault`); a real `.env` with
  `APP_ENV=development` exported into the process breaks the Host guard (`testserver` rejected).
- Several `.py` files import `pypfopt`/`transformers`/`torch` lazily; a collection error with
  `ModuleNotFoundError` is a local environment gap, not a bug.
- The built-in browser cannot render PDFs (it opens a save dialog). Download with the user's approval and
  read with `pdftotext`. Edge marks XML downloads as "Unconfirmed .crdownload": the user must press
  "Conservar". Programmatic JS clicks do not trigger downloads; real clicks do.
- GBM web: only 60 days of history; monthly statements and annual constancias are under
  *Documentos*. On constancias the first click generates the file and the second downloads it.
- `google-genai` retries every failed request 5 times on its own. `GeminiClient` turns that off, so one
  attempt is one request and one `llm_calls` row: failed requests also count against the daily quota.
- `.agents/`, `.claude/`, `.atl/`, `skills-lock.json` are local AI-tooling cache: do not commit them.

## 9. Status by phase (local plan, Phases A–F)

- **A — catch up: done.** PRs #16–#22 merged, migrations `0010`–`0018` applied to the real DB, daily
  backup + restore test, scheduled tasks hardened.
- **B — tax verification: done.** 40/48 parameters and 35/44 calendar dates verified with quotes;
  official CFDI catalog extracted; 8 questions for the accountant in `docs/sat/verificacion-2026-10.md`.
- **C — the user's real data: mostly done.** CFDI importer + UI, broker constancia importer + UI +
  reconciliation, GBM operations/dividends/interest captured in the investment ledger (accounts: Trading
  MX and Smart Cash). **Pending: importers for banks other than BBVA nómina** (see section 10).
- **Recent milestones merged (2026-11):** PRs #29–#30 (hand-off bundle, prediction NaN fix), PRs #31–#42
  (full UI redesign, Rosen charts, light theme, home dashboard, Telegram page, full width), PR #38 (WSL
  Ubuntu 24.04 runtime with systemd user units and gpg-encrypted backups), PR #41 (hourly news ingestion),
  and PRs #43–#44 (Gemini foundation with daily budget guards, migration 0019, and hourly headline sentiment scoring).
- **Merged in 2026-12:** audit remediation, native Windows runtime, daily analysis and news digest, and PRs
  #101–#112 (among them the emergency envelope, portfolio performance with manual prices, new Gemini models and
  the on-demand local AI).
- **D — new features, E — model and data, F — quality: items in section 10 still pending.** Outside the
  original D list, the UI redesign and the Gemini foundation shipped (see milestones above).
- Open PRs (2026-12-26): Dependabot **#100** (Python, CI green) and **#113** (npm, fails CI), both unreviewed.
- Tests at last count (2026-12-26): 1,297 backend passed + 1 skipped; 288 UI passed; CI green on `main`.

## 10. Pending tasks

**Agent-owned, in order**

0. **Audit remediation: done** (`odd/tasks/audit-remediation.md`). Feature ideas, some already built, are in
   `docs/research/funcionalidades-propuestas.md`: check the code before starting one.

1. **Bank statement importers** (details in `private/`): YAML
   mapping profile per bank built from a **real** file (never invent columns), preview, per-row
   fingerprint against duplicates, reconcile against CFDI. BBVA nómina PDFs are done
   (`ops/import_bank_statement.py`); the other banks wait for the user's files.
2. **Manual prices for funds** (mix A+B, section 6): done.
3. **Gemini integration follow-ups** (`odd/tasks/gemini-integration.md`):
   - G1/G2 done (migration `0019_llm.sql` already applied on the live DB).
   - G3: News digest with Gemini 3.5 Flash-Lite every 2 h + API (done).
   - G4: Daily analysis with Gemini Helium (Hydrogen and 3.8 Flash as fallbacks) at 07:30 + API + home card "Lo que dice la IA hoy" (done).
   - G5: "¿Por qué esta señal?" on Mercados (on-demand Hydrogen explanation per ticker).
   - G6: Embeddings for duplicate/related news (`gemini-embedding-2`).
   - G7: Analyze a public URL + optional TTS daily briefing (Gemini 3.8 Flash TTS).
   - G8: AI page (usage today vs budget, outputs).
4. **UI redesign follow-ups** (`odd/tasks/ui-redesign.md` L6, L9, L10; heatmap contrast, ▲/▼ marks, table
   view, `role="group"` container and sector summary are done):
   - Faint "ACCIONES" chip (not on the heatmap: check `AssetSwitcher` on Mercados), blank space in some
     home cards, real wheel zoom and buy/sell markers verification with live data.
   - Heatmap, optional: arrow-key navigation inside the treemap (it still has 101 tab stops; the table is
     the alternative today) and an axe run on the page.
   - Mercados plain language: the Simulación tab, the decision card (Comprar/Mantener/Vender), the metric
     names shared with Backtests (`marketsCopy.ts`) and the risk notice are done. The Precio, Riesgo,
     Resumen and Auditoría tabs still use technical wording, and the chips written by the backend ("Modelo
     extra_trees:auto_…", "Feature set technical_v2") are still raw.
   - Paper trading size: BTC-USD's only simulated trade moves the position by 0.11% of the account, so its
     curve only ranges USD 10,000-10,006 (+0.06%). Not investigated: probably the per-signal
     `risk.position_size` in the stored metadata, not `default_position_size` (0.10).
5. **GBM statements importer** (repeatable): the capture was done with throwaway scripts that were not
   kept. Parse `pdftotext -raw` output of the monthly statements (operations, dividends, ISR, reporto
   interest). Some older statements are missing locally.
6. **Annual constancia 2026** (issued ~Jan–Feb 2027): import via UI, reconcile real vs nominal interest.
7. **Phase D** (one PR each): server-side watchlist + price/%-move alerts via the Telegram bot (B8);
   macro events in the calendar (B7; the tax calendar is done);
   TWR and comparison vs CETES and inflation (B12; XIRR, S&P 500 and IPC are done); assisted FIBRA distributions (B13);
   crypto positions/lots with Koinly/CoinTracker CSV import, no API keys in the repo (B14); rebalancing
   (B24; allocation and the buy-only plan are done).
8. **Phase E**: retrain with the embargo fix and compare against `buy_and_hold`; confidence calibration
   (Brier, reliability curve by decile, isotonic/Platt per fold, M-4); yfinance retries with backoff,
   `change_pct` null with a single bar, incremental download with weekly full refresh (B20); evaluate a
   price API with clear terms as Yahoo backup (`stooq_provider` stays broken).
9. **Phase F**: axe accessibility pass on every view, contrast/focus/responsive table (B22).
10. Smaller blocks in `docs/ROADMAP.md`: B9 readiness checklist, B11 dated FX in the personal ledger and
    FIRE on investable assets, B15 tax parameters in the app, B17 China macro (optional `akshare`),
    B18 term calculator, B19 more markets.

**User-owned**

- Bring the bank statements (CSV/Excel/PDF) to `private/estados-de-cuenta/`; download expense CFDIs from
  the SAT portal (received, 2026) and upload them in Finanzas → Facturas; have the **accountant** answer
  the 8 questions; optionally email the broker (`Corrección de datos fiscales`) to reissue the 2024
  constancias issued to the generic RFC.
- Decide: crypto cost method (average / FIFO / specific ID) and the 3-salaries-per-year exemption for
  crypto; when to apply the INPC cost update and with which series.
- Configure `BANXICO_TOKEN`, `FINNHUB_API_KEY`, `SEC_USER_AGENT`, `GEMINI_API_KEY`, `FRED_API_KEY` (free; the keyless FRED CSV answers 403) (features say "no configurado" until then).
- Keep an off-disk copy of the backups (an off-disk sync is set up) and review Dependabot PRs.

## 11. Improvement proposals not implemented

- Fix Dependabot **#113** (npm bump, fails CI) before merging; review **#100** (Python deps).
- Show the **real interest loss** (LISR art. 134, carried forward 5 years) as its own tracked figure.
- Show the verification `status` of each tax parameter in the UI (the YAML loader and the calendar status exist).
- A sentinel opt-in that logs any console window that appears, if the user still sees terminal flashes
  (all Faro tasks were measured clean on 2026-10-20: none spawned a visible console).
- Positions view: allocation by country, and a "what changed" panel per month.
- Model governance: survivorship bias (M-5), `adj_close` / total-return labels (M-6), `fundamental_v1`
  covers ~66 of 101 stocks (financials, utilities and quarterly-only filers need sector variants).

## 12. Tests and checks

- On native Windows use `.venv\Scripts\` instead of `.venv/bin/` in these commands.
- Types: `.venv/bin/mypy api brain collector ops db` (CI runs it before the tests and stops there if it fails).
- Backend: `.venv/bin/pytest -q` (a few files need `pypfopt`/`torch`/`transformers` to collect).
- Frontend (in `ui/`): `npm run lint`, `npm test`, `npm run build`.
- CI (`.github/workflows/ci.yml`) runs pytest after `python -m db.migrate`, then UI lint, Vitest and build,
  on push and pull requests.
- Real-app checks after a change: restart the tasks as in `docs/WINDOWS.md`; open `http://127.0.0.1:47319`;
  `GET http://localhost:47318/api/health`.
