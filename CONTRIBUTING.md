# Contributing

Thanks for helping improve Faro. This project handles market data, model artifacts, and deployment secrets, so contributions should be reviewable, reproducible, and careful with credentials.

## Local Setup (native Windows)

1. Install Python 3.14, Node.js 24, PostgreSQL 18 (port 5432) and Git for Windows. Then, from the repository root in PowerShell:

```powershell
py -3.14 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
npm --prefix ui ci
```

2. Create a local environment file from the template:

```powershell
Copy-Item docs/env.template .env
```

3. Fill local credentials only. Never commit `.env`.

The always-on services and scheduled jobs are described in `docs/WINDOWS.md`.

## Development Workflow

Use a focused branch for each change:

```powershell
git switch -c codex/<short-change-name>
```

Keep commits reviewable. A good commit should contain one coherent behavior, its tests, and any docs needed to understand it.

## Verification

Run the checks that match your change.

Backend and pipeline:

```powershell
.venv\Scripts\python.exe -m pytest -q
.venv\Scripts\python.exe -m ruff check .
.venv\Scripts\python.exe -m mypy api brain collector ops db
```

Local Postgres schema check, only when your local `.env` points to the intended database:

```powershell
.venv\Scripts\python.exe -m collector.schema_check
```

Frontend:

```powershell
cd ui
npm run lint
npm test
npm run build
```

Whitespace/config sanity:

```powershell
git diff --check
```

## Secret Safety

- Do not commit `.env`, Supabase service keys, database passwords, provider tokens, or broker credentials.
- Frontend variables must use public/anon keys only.
- Backend, collector, training, and GitHub Actions may use server-side credentials through private environment variables or GitHub Secrets.
- If a credential is exposed, rotate it before continuing development.

Before committing security-sensitive changes, scan staged diffs for Supabase access tokens, database URLs, service-role keys, JWT-looking values, and provider credentials. Keep the scan patterns local so the repository itself does not store secret signatures that trigger automated scanners.

## SDD Changes

Major feature work should use OpenSpec artifacts under `openspec/changes/<change-name>/`:

- `proposal.md`: intent and scope.
- `specs/`: requirements and scenarios.
- `design.md`: technical approach.
- `tasks.md`: implementation checklist and verification plan.

Keep active changes small enough to review comfortably. If a change is likely to exceed 400 changed lines, split it into chained work units.
