# Changelog

All notable project changes should be documented here.

## Unreleased

### Added

- TradingView notice and link under the charts drawn with `lightweight-charts`, as its licence asks.
- Buscador tab in Mercados: TradingView stock screener for the US, Mexico and Canada.
- Economic calendar for Mexico and the US in Macro (TradingView widget).
- TradingView advanced chart as an option beside the Faro chart in Señales. Tickers map to their exchange in `tradingViewSymbol.ts`, each one checked against TradingView.
- TradingView heatmap in Mapa de calor (S&P 500, Mexico through BIVA, Canada, US ETFs and crypto), next to the map and table drawn with Faro data. Widgets load in an isolated cross-origin iframe (`ui/src/components/TradingViewFrame.tsx`), never through TradingView scripts in the page.
- Country flags in Panorama: each market group (EE.UU., México, Canadá, China y Hong Kong) shows its flag(s) beside the title, and currency pairs and US rates show the flags they link. SVG via `country-flag-icons` (MIT), not emoji, because Windows draws flag emoji as two letters.
- Full visual UI redesign (PRs #31–#42): responsive full-width layout; AppShell with `StaggeredMenu` sidebar and URL-based routing (`/`, `/mercados`, `/panorama`, `/macro`, `/mapa-de-calor`, `/finanzas`, `/inversiones`, `/telegram`); light and dark themes with `SquishSwitch`, circular expanding transition, and `SlicedWaves` background; home dashboard with `SplitText` greeting, `Magic Bento` summary grid, scheduled-analysis `Counter`, and status cards; dedicated Telegram bot control page with interactive notification rule switches (`PUT /api/telegram/rules/{rule_id}`); standardized Tabler icons (`@tabler/icons-react`) with `WarmTooltip`; Rosen Charts integration for all standard charts and restyled TradingView candlesticks with custom tooltip (ECharts removed).
- Home dashboard and system summary endpoints (`api/routers/dashboard.py` mounted at `/api`): `/api/dashboard/signals` (promising and discard rankings), `/api/dashboard/crypto` (price series with sparklines), `/api/news` (recent headlines and sentiment), `/api/system/jobs` (scheduled jobs status and next runs), `/api/telegram/status` and `PUT /api/telegram/rules/{rule_id}` (rule toggles).
- WSL systemd operational runtime (PR #38): always-on dashboard (`faro-api.service` on 47318, `faro-ui.service` on 47319) and scheduled tasks moved to WSL (Ubuntu-24.04) systemd user units (`ops/linux/systemd/`) with `install_systemd.sh`, `Persistent=true` catch-up for timers, and Windows logon keepalive (`ops/linux/wsl-keepalive.vbs`).
- Encrypted database backups (PR #38, B27): AES-256 symmetric encryption via gpg (`FARO_BACKUP_PASSPHRASE`) in `ops/backup_db.py` before backups land in `FARO_BACKUP_DIR`.
- Hourly news ingestion (PR #41): systemd timer (`faro-news.timer`) and runner (`ops/ingest_news.py`) ingesting company headlines hourly from Finnhub between 06:05 and 23:05.
- Google Gemini LLM integration (PRs #43–#44): client in `brain/llm/` with daily Pacific-time budget guards and RPM pacing, migration `0019_llm.sql` (`llm_calls`, `llm_outputs`), `/api/ai/status` endpoint, and hourly headline sentiment scoring via `gemini-decision-1` (free tier, public market/news data only; D12 privacy respected).
- Personal finance: ledger, budgets, net worth, recurring bills, goals, Telegram expense bot.
- Markets and macro: Panorama, heatmap with real market caps (US, Mexico, Canada), US and Mexico inflation and rates.
- Investment ledger (average cost per account, MXN gains with dated FX, FIBRAs, interest, dividends) and yearly worksheets; migrations `0016`-`0018`.
- CFDI 4.0 invoice importer and CFDI de Retenciones (broker constancias) importer with reconciliation against the ledger; UI panels in Finanzas and Inversiones.
- Verified Mexico tax parameters and calendar (`config/tax/`) and the official CFDI catalog (`config/sat/`); research in `docs/sat/`.
- Local database backup (`ops/backup_db`), daily backup task, and a verified machine-transfer bundle (`ops/transfer.py`, `ops/prepare_transfer.ps1`, PR #30).
- `AGENTS.md` as the single entry point for agents, `docs/MIGRACION-NUEVA-PC.md`, `docs/env.template`, `docs/ROADMAP.md`.
- Three more tracked cryptocurrencies: BNB-USD, XRP-USD and SOL-USD (with BTC-USD and ETH-USD they are the five largest by market cap once stablecoins are left out, per CoinGecko on 2026-12-17). Yahoo Finance serves them; the daily cycle downloads their history, and they get model signals after the next weekly retrain (Sundays 06:40). The universe is now 106 assets: 5 crypto + 101 stocks.

### Changed

- `AGENTS.md` is now `CLAUDE.md`, with the runtime, backend and frontend map, and pending list brought up to date.
- Walk-forward evaluation takes an embargo; the backtest has a real buy-and-hold baseline and per-stride Sharpe annualization.
- Migration checksums ignore CRLF; `*.sql` files are kept LF (`.gitattributes`).
- Scheduled tasks run if missed and on battery.
- The API rejects unexpected `Host` headers and ignores `X-Forwarded-For` unless `API_TRUST_PROXY` is set.
- Mercados in plain Spanish: the paper trading tab is now "Simulación" ("Simulación con dinero ficticio") with one-line explanations behind a "?" for each metric (Valor de la cuenta, Resultado, Peor caída, Operaciones, Capital invertido, Costo por operación), the same names in the Backtests tab, BUY/HOLD/SELL shown as Comprar/Mantener/Vender, positions as Sin posición/Comprado/Vendido en corto, and a sentence that says why an account did not move (for example the model only recommended "mantener"). Small percentages no longer read as "0%" (0.06% stays 0.06%). Missing accents fixed ("Exposición", "señales", "gráfico", "Política global").

### Fixed

- Señales and the heatmap showed each daily bar one day early (the close of December 31 as December 30). The day is now read in UTC (`ui/src/lib/barDay.ts`); stored prices were already right.
- `/api/predictions/{ticker}` returned a 500 for un-evaluated predictions (NaN in JSON).
- Quantities in the investments view are shown without trailing zeros.
- Paper trading came out empty for every ticker: the simulation received the OLDEST 750 prices (`ORDER BY timestamp ASC LIMIT`), which ended years before the first prediction, so no price followed any signal. The endpoint and the daily job now load the latest predictions and prices (`load_paper_trading_inputs`), so the daily cycle also starts saving runs.

## 2026-07-11

### Added

- Professional improvement roadmap covering CI, data quality, drift monitoring, advanced models, model registry, shadow mode, observability, security, and broker-readiness.

## 2026-07-08

### Added

- Supabase RLS hardening for public market/model tables.
- Incumbent comparison guard for re-training promotion.
- Daily operational and weekly controlled retraining schedules.
- Optional operational webhook notifications.
