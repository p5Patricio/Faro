# Family spaces: a separate finance space for the user's parents

Objective: keep the parents' money (accounts, spending, income, subscriptions, monthly investment set-aside) apart from the user's own, with a selector to switch spaces. Branch: `claude/family-spaces-1` and successors. Delivery: `ask-on-risk`, one PR per block. Runners: `.venv/bin/pytest -q`, `cd ui && npm run lint && npx vitest run && npm run build`.

## Specs

- **S1. Separate space with a selector.** The user chose: "Un espacio aparte para mis papás con selector". Every personal-finance record (accounts, categories in use, transactions, budgets, net worth, recurring bills, goals, sync batches) belongs to exactly one space. Existing data belongs to the user's own space ("Mis finanzas"). A new space exists for the parents ("Mis papás"). The UI switches spaces with a selector, and every Finanzas view, the Inicio finance cards and the API only show the selected space. Assumption: the Telegram bot keeps booking into the user's own space; investments, CFDI and constancias stay the user's own (they are not part of this feature).
- **S2. Parents' income.** "mi mama es pensionada y es nuestra principal fuente de ingreso aunque ciertos meses recibimos apoyo del gobierno". The pension is fixed monthly income; the government support is variable income that only arrives in some months.
- **S3. Parents' accounts.** "la mayoria de sus transacciones sale de una cuenta de bbva aunque tiene una linea de credito tambien y tienen otra tarjeta de banorte". Three accounts in the parents' space: BBVA account, BBVA credit line, Banorte card.
- **S4. Statement import.** "te dare los estados de cuenta de la cuenta de mis padres". Importers per bank built from the REAL files (never invented columns), with preview, per-row fingerprint against duplicates, into the selected space. Waiting for the files.
- **S5. Subscriptions.** "ellos tienen varias subscripciones para ver contenido en la tele y yo tengo tambie algunas subscripciones" and "te dare acceso a los correos de mi papa y mios para que busques las subscripciones". Subscriptions are recurring bills in the right space (the parents' or the user's). Mail access is read-only and only for subscription receipts; only name, amount, currency, billing day and source are stored. Waiting for mail access.
- **S6. Control spending and set aside for investing.** "necesito controlar todos sus gastos y apartar cierto ingreso mensual para invertir". Budgets for the parents' spending and a monthly investment set-aside goal in their space.
- **S7. Plain for the parents.** "mis padres ya son bastantes mayores ... su educacion financiera es bastante nula". The parents' views use plain Spanish ("tú", no voseo), no jargon, large readable text. Informational only, never investment advice.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S1 | delegated (context backstop) | done, verified; migration NOT applied to the real DB | claude/family-spaces-1 |
| T2 | S1, S7 | delegated (context backstop) | done | claude/family-spaces-1 |
| T3 | S3, S2, S6 | inline | pending: after T1/T2 and the migration is applied | |
| T4 | S4 | inline or delegated | waiting for the statement files | |
| T5 | S5 | inline | waiting for mail access | |

Risk: T1 is high risk, item 1. It is a migration that adds a space to existing stored rows, so it gets an independent verifier, and the migration runs on the real DB only after a backup and the user's yes.

## Log

- L1 (2026-12-19), user: "Muy bien hay una nueva seccion que necesito crear la cual es muy importante, la app ya tiene bastantes funcionalidades buenas para controlar todo el tema de economia y finanzas en mi vida pero no solo es para mi esta app tambien la quiero construir para mis padres y que nos sirva para controlar su vida financiera, mis padres ya son bastantes mayores entonces les da mucha gracia ponerse a controlar el dinero en este punto de su vida ademas de que su educacion financiera es bastante nula. ellos tienen varias subscripciones para ver contenido en la tele y yo tengo tambie algunas subscripciones, la mayoria de sus transacciones sale de una cuenta de bbva aunque tiene una linea de credito tambien y tienen otra tarjeta de banorte, mi papa era carpintero que ya esta retirado, y mi mama es pensionada y es nuestra principal fuente de ingreso aunque ciertos meses recibimos apoyo del gobierno asi que necesito controlar todos sus gastos y apartar cierto ingreso mensual para invertir, mañana te dare acceso a los correos de mi papa y mios para que busques las subscripciones y tambien te dare los estados de cuenta de la cuenta de mis padres asi que ve preparando todo"
- L2 (2026-12-19), user: "Un espacio aparte para mis papás con selector". Finding: no finance table has an owner today (0008), and about 66 SQL references across `collector/repositories/finance_*.py`, `ops/finance_bot*.py`, `ops/backup_db.py` and `api/` need scoping.
- L3 (2026-12-19): T1 by a Claude Sonnet writer: migration 0020 (`finance_spaces` seeded personal/familia; `space_id NOT NULL DEFAULT finance_personal_space_id()` on accounts, transactions, budgets, net-worth snapshots, recurring bills, goals, sync batches; child tables inherit through their parent; categories stay shared; unique indexes re-scoped per space), repositories and `/api/finance/*` take `?space=` (default `personal`, unknown slug 404, 503 until 0020), `GET /api/finance/spaces`, bot stays in `personal`, backup exports `finance_spaces`. The writer also grep-counted a `.env` line (value never seen or used); disclosed to the user.
- L4 (2026-12-19): independent verifier (item 1): no blockers. Rehearsed 0001-0019 + rows + 0020 twice in a throwaway schema of the TEST DB: counts unchanged, all rows in `personal`, second run no-op, per-space uniqueness proven; API isolation proven. Advisories 1-2 fixed inline: a bill can no longer link an account of the other space (422 "La cuenta indicada no existe.") and a payment can no longer link a transaction of the other space (422 "La transacción indicada no existe."); RED observed without the guard. Advisory 3 (bot sync status unscoped) left: only the bot writes it, into `personal`.
- L5 (2026-12-19): T2 by a Claude Sonnet writer: `useFinanceSpace()` (localStorage `faro.financeSpace`, fallback `personal`), labelled select on Finanzas, "Estás viendo: Mis papás" header, finance query keys carry the space, Inicio card names its space. Checks: pytest 1,112 passed + 1 skipped, ruff and mypy clean; UI lint clean, Vitest 267 passed, build OK.
- Next: show the user migration 0020, back up the real DB, get a yes, then merge, apply and seed the parents' space (T3).
