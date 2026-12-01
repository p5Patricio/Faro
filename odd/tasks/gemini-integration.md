# Gemini integration (free tier, public data only)

Objective: use Google Gemini models (AI Studio free key, `GEMINI_API_KEY`) for public-data analysis in Faro.
Branches `claude/gemini-<n>` off `main`, one PR per block. Runners: `pytest -q`, `npm run lint|test|build`.
Writers: Antigravity Gemini 4 Neon (logic) / Hydrogen (mechanical), verified by Claude.

## Specs

- S1 Models and budgets (user's AI Studio free limits, 2026-11-28 screenshot): Gemini 4 Hydrogen 5 RPM /
  250K TPM / 20 RPD ("el modelo más potente para el tema de recomendaciones"); Gemini 3.8 Flash 5 / 250K /
  20; Gemini Decision 1 200 / 50K / 10K ("un modelo que pueda recibir varias peticiones dependiendo del
  volumen para faro"). Faro counts calls per model per day and stops before the limit (assumption:
  Hydrogen <= 15/day, 3.8 Flash <= 15/day, Decision 1 <= 5,000/day; configurable).
- S2 Public data only on the free key (terms: unpaid content "used to improve" products, human review).
  Personal data (transactions, CFDI, portfolio amounts, statements) never goes to Gemini. "todo el tema
  de cambiar la D12 para mis datos personales. Creo que podría ejecutar una ia local para eso, pero ese
  tema después lo vamos a revisar" → deferred.
- S3 Hourly headline sentiment with Gemini Decision 1 (choice: negative/neutral/positive, calibrated
  probabilities), batched in one request per run; FinBERT weekly job stays as fallback.
- S4 News digest with Gemini 3.8 Flash every 2 hours (all new headlines in one call), Spanish.
- S5 Daily analysis with Gemini 4 Hydrogen after the daily cycle: briefing + promising/discard stocks with
  reasons from public inputs (model signals, crypto, macro, news digest). Informational, labeled
  "Generado por IA", never phrased as advice (AGENTS.md: Faro never gives investment advice).
- S6 "¿Por qué esta señal?" on /mercados: on-demand Hydrogen explanation per ticker, cached per ticker/day.
- S7 "lo que podemos hacer con la clave gratuita con los datos publicos": related/duplicate news with
  `gemini-embedding-2`; analyze a public URL (URL context tool); optional spoken daily briefing
  (Gemini 3.8 Flash TTS, 10 RPD).
- S8 Transparency: an AI page showing per-model usage today vs budget, last outputs and their model/date.
- Constraints: key backend-only (never VITE_); SDK `google-genai` (Interactions API for generation,
  `client.decisions.create` for Decision 1, api_version v1beta); JSON schema outputs validated with
  pydantic; timeouts + graceful "no configurado"; LLM output never feeds ML features without model
  version; new tables need migration 0019 shown to the user + backup before applying (AGENTS.md).

## Tasks

| ID | Specs | Route | Status | Commit/PR |
|---|---|---|---|---|
| G1 Foundation: brain/llm client (interactions + decisions), budget guard, migration 0019 (llm_calls, llm_outputs), requirements | S1, S2 | delegated (Neon) | done (PR #43; migration 0019 applied on the live DB, checked 2026-11-29) | claude/gemini-1-foundation |
| G2 Hourly headline sentiment with Decision 1 in ops/ingest_news | S3 | delegated | done (PR #44) | claude/gemini-2-sentiment |
| G3 News digest (3.8 Flash, every 2 h) + API + home card | S4 | delegated | pending | |
| G4 Daily analysis (Hydrogen) + API + home card | S5 | delegated | pending | |
| G5 "¿Por qué esta señal?" on Mercados | S6 | delegated | pending | |
| G6 Embeddings: duplicate/related news | S7 | delegated | pending | |
| G7 Analyze a public URL + optional TTS briefing | S7 | delegated | pending | |
| G8 AI page (usage vs budget, outputs) | S8 | delegated | pending | |

## Log

- L1 (2026-11-28, user, verbatim): "Aquí te paso lo que pude ver en Google AI Studio. Respecto a los límites
  de uso y los modelos disponibles, hay que usar el modelo más potente para el tema de recomendaciones y un
  modelo Que pueda recibir varias peticiones dependiendo del volumen para faro, que permita hacer un resumen
  de todo lo que necesitamos. Tomando desencuentras las implementaciones necesarias. E investiga qué más
  podríamos hacer con un modelo de Google en Faro"
- L2 (2026-11-28, user, verbatim): "Arranca con el plan. También tenemos que incluir Lo que podemos hacer con
  la clave gratuita con los datos publicos y todo el tema de cambiar la D12 para mis datos personales. Creo
  que podría ejecutar una ia local para eso, pero ese tema después lo vamos a revisar."
- L3 (2026-11-28) Verified with the user's key: google-genai 3.6.1; models available: gemini-4-hydrogen,
  gemini-3.8-flash, gemini-3.6-flash, gemini-3.5-flash-lite, gemini-decision-1. Decision 1: 4 headlines
  (EN + ES) in one request, 1.87 s, 437 input tokens, correct labels with calibrated probabilities.
  Interactions structured JSON on gemini-3.5-flash-lite: valid, 6.6 s. Neon/Argon/Carbon: paid only.
- L4 (2026-11-28) G1 verified: 1007 backend tests, migration 0019 idempotent with before/after header. PR #43.
  Blocked: G2-G4 build on unmerged PRs #39-#42 (home, news job); migration 0019 needs user OK + backup.
- L5 (2026-11-29) G2 verified and merged in PR #44 (commit 502bf3d): scores unscored headlines newest-first
  via Gemini Decision 1 in `ops/ingest_news.py`, throttled by RPM/RPD in `GeminiClient.decide`, with graceful
  fallback on missing key or exceeded daily budget. FinBERT weekly job remains fallback. 5 tests in
  `tests/test_llm_sentiment.py`; full backend suite 1,018 passed + 1 skipped on `main` (2026-11-29).
- L6 (2026-11-29) Migration 0019 verified as applied on the live DB (read-only check). Next: G3.
