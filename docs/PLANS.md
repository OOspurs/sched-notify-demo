# Implementation Plan

> Execution plan for the take-home demo. Time budget: **5–6 hours**, no buffer.
>
> Companion docs:
> - [ARCHITECTURE.md](../ARCHITECTURE.md) — what is being built
> - [HARNESS.md](../HARNESS.md) — how it stays correct
> - [docs/generated/db-schema.md](./generated/db-schema.md) — DDL
> - [infra/README.md](../infra/README.md) — local + cloud topology

## Time budget

| Phase | Duration | Deliverable | Harness layer |
|---|---|---|---|
| 0 — Bootstrap | 0.25h | Next.js + Prisma + Postgres + tooling skeleton | foundation |
| 1 — UI visual direction | 0.5h | Hi-fi HTML prototypes via huashu-design; user picks direction | design phase |
| 2 — DB schema | 0.75h | Prisma schema + 3 migrations + seed | Layer 1 |
| 3 — Service layer | 0.75h | `withTransaction`, services, outbox | Layer 2 |
| 4 — API | 0.5h | 4 REST route handlers + Zod | Layer 3 |
| 5 — UI implementation | 1.0h | `dispatch` + `schedule` pages, translated from Phase 1 | app layer |
| 6 — Tests | 1.0h | property + example + boundary-grep + lifecycle | Layer 4 |
| 7 — ESLint plugin | 0.5h | 4 rules + per-rule tests | Layer 5 |
| 8 — CI | 0.25h | `.github/workflows/ci.yml` | Layer 6 |
| 9 — README + final pass | 0.5h | Trade-off-led narrative; cross-link sweep | storytelling |
| **Total** | **6.0h** | | |

**No buffer.** If the budget slips, cut order:
1. Drop the 4th ESLint rule (keep 3)
2. Property test → example-only
3. Skip terraform stub (keep `infra/README.md` philosophy only)
4. UI polish to functional minimum

## Dependency graph

```
   ┌──────── Phase 0 ────────┐
   │ Bootstrap (deps + dirs) │
   └──────────┬──────────────┘
              │
              ├──────────────────┬──────────────────┐
              ▼                  ▼                  ▼
   ┌──────────────────┐  ┌──────────────┐    ┌────────────┐
   │ Phase 1          │  │ Phase 2      │    │ Phase 7    │
   │ huashu-design    │  │ DB schema    │    │ ESLint     │
   │ (visual)         │  │              │    │ plugin     │
   └─────────┬────────┘  └──────┬───────┘    │ (parallel) │
             │                  │            └─────┬──────┘
             │                  ▼                  │
             │          ┌──────────────┐           │
             │          │ Phase 3      │           │
             │          │ Service      │           │
             │          └──────┬───────┘           │
             │                 ▼                   │
             │          ┌──────────────┐           │
             │          │ Phase 4      │           │
             │          │ API          │           │
             │          └──────┬───────┘           │
             │                 │                   │
             └──┬──────────────┘                   │
                ▼                                  │
        ┌──────────────┐                           │
        │ Phase 5      │                           │
        │ UI impl      │                           │
        └──────┬───────┘                           │
               ▼                                   │
        ┌──────────────┐                           │
        │ Phase 6      │                           │
        │ Tests        │                           │
        └──────┬───────┘                           │
               ▼                                   │
               ├───────────────────────────────────┘
               ▼
        ┌──────────────┐    ┌──────────────┐
        │ Phase 8 (CI) │ ──▶│ Phase 9      │
        └──────────────┘    │ README       │
                            └──────────────┘
```

Phase 1 (visual direction) and Phase 7 (ESLint plugin) are independent; do Phase 1 first to inform UI, defer 7 until Phase 5 is settled (rules need real code to lint against).

---

## Phase 0 — Bootstrap (0.25h)

**Files created**
- `package.json` (Next.js 15, Prisma, TypeScript, Vitest, fast-check, Zod, shadcn deps)
- `tsconfig.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)
- `next.config.ts`
- `vitest.config.ts`
- `eslint.config.ts` (placeholder for Phase 7 plugin wire-up)
- `docker-compose.yml` (postgres + web + worker placeholder)
- `.env.example`, `.gitignore`, `README.md` stub
- `Makefile` (`make dev`, `make harness`)

**Validation**
- `pnpm install` succeeds
- `pnpm dev` starts Next.js on :3000
- `docker compose up -d db` brings Postgres up

**Commit**: `chore: bootstrap Next.js + Prisma + Postgres + tooling`

---

## Phase 1 — UI visual direction (0.5h)

**Tool**: `huashu-design` skill (HTML hi-fi prototypes in 2–3 visual directions).

**Outputs** (saved to `docs/design-docs/frontend/`)
- `dispatch.html` — manager view: list of unscheduled quotes, technician picker, time-slot picker, conflict feedback
- `schedule.html` — technician view: today's jobs, "mark complete" button, completed history
- (optional) `dispatch-alt.html`, `schedule-alt.html` — alternative direction

**Validation**: user selects one visual direction. Selected version drives Phase 5.

**No commit**: HTML prototypes are design artifacts, not source code. Kept under `docs/design-docs/frontend/` for reference and trade-off narrative in README.

---

## Phase 2 — DB schema (0.75h)

**Files**
- `prisma/schema.prisma` — 5 models (`Manager`, `Technician`, `Quote`, `Job`, `Notification`) matching `docs/generated/db-schema.md`
- `prisma/migrations/0001_extensions/migration.sql` — `CREATE EXTENSION btree_gist`
- `prisma/migrations/0002_init/migration.sql` — Prisma-generated tables, FKs, basic indexes
- `prisma/migrations/0003_constraints/migration.sql` — hand-written: CHECK, EXCLUDE, partial indexes
- `prisma/seed.ts` — 3 managers, 3 technicians, 5 quotes (3 open, 2 already scheduled)

**Commands**
```bash
pnpm prisma migrate dev --name init --create-only   # then hand-edit 0003
pnpm prisma migrate deploy
pnpm prisma db seed
```

**Validation**
- `\d job` in psql shows all CHECK and EXCLUDE constraints
- Manual psql test: insert two overlapping rows for same tech → second fails with `23P01`
- `pnpm prisma migrate diff --exit-code` returns 0 (no drift)

**Commit**: `feat(db): schema + EXCLUDE constraint + seeds`

---

## Phase 3 — Service layer (0.75h)

**Files**
- `src/lib/db/client.ts` — Prisma singleton (Next.js dev-mode safe)
- `src/lib/db/transaction.ts` — `withTransaction(fn)` helper
- `src/lib/db/ids.ts` — branded ID types (`ManagerId`, `TechnicianId`, `QuoteId`, `JobId`)
- `src/lib/services/assignment.ts` — `assignQuote(tx, input)`, `cancelJob(tx, id)`. Includes quote.status sync.
- `src/lib/services/jobs.ts` — `completeJob(tx, id)`. Includes quote.status sync.
- `src/lib/notifications/outbox.ts` — `writeNotification(tx, ...)`; called inside service tx
- `src/lib/services/quotes.ts` — `listOpenQuotes()`, `getQuote(id)`

**Validation**
- TS compiles
- Manual smoke (Node REPL or temporary script): `assignQuote()` succeeds; second call to same tech+window throws `Prisma.PrismaClientKnownRequestError` with code `P2034` or raw `23P01`

**Commit**: `feat(svc): service layer + outbox + branded IDs`

---

## Phase 4 — API (0.5h)

**Files**
- `src/lib/validators.ts` — Zod schemas (request + response shapes)
- `src/lib/auth.ts` — `getCurrentUser()` reads cookie, returns `{kind, id}`
- `src/app/api/quotes/route.ts` — `GET /api/quotes?status=open`
- `src/app/api/jobs/route.ts` — `POST /api/jobs` (assign)
- `src/app/api/jobs/[id]/complete/route.ts` — `POST /api/jobs/:id/complete`
- `src/app/api/technicians/[id]/jobs/route.ts` — `GET` technician's schedule

**Validation**
- `curl` all 4 endpoints, get expected JSON shapes
- Concurrent assign to same slot → one 201, one 409 with structured `{error: 'slot_taken', conflicting: {...}}`

**Commit**: `feat(api): REST endpoints + Zod validation`

---

## Phase 5 — UI implementation (1.0h)

**Files**
- `src/app/layout.tsx` — top bar with current-user picker (cookie write)
- `src/app/page.tsx` — landing routes by current-user kind
- `src/app/dispatch/page.tsx` — RSC; fetches open quotes + technicians; renders form translated from Phase 1 HTML
- `src/app/schedule/page.tsx` — RSC; fetches my-jobs; renders list with complete button
- `src/components/*` — shadcn/ui components (button, card, dialog, select, table)
- `src/app/globals.css` — Tailwind base + shadcn variables

**Validation**
- Manager flow: pick quote → pick tech → pick slot → submit → success
- Conflict flow: pick taken slot → 409 surfaces clear inline error
- Technician flow: see my jobs → click complete → status updates

**Commit**: `feat(ui): dispatch + schedule pages`

---

## Phase 6 — Tests (1.0h)

**Files**
- `tests/setup.ts` — testcontainers/postgres bootstrap, runs migrations
- `tests/conflict.property.test.ts` — fast-check, 50 random concurrent assigns
- `tests/conflict.example.test.ts` — focused two-request race
- `tests/lifecycle.test.ts` — state machine: scheduled→completed, scheduled→cancelled, illegal transitions rejected
- `tests/notifications.test.ts` — outbox writes inside same tx as job mutation; rollback discards both
- `tests/boundary-grep.test.ts` — fails CI if `prisma\.\w+\.(create|update|delete|upsert|deleteMany|updateMany)` is found outside `src/lib/services/`
- `tests/quote-status-sync.test.ts` — service-layer sync: assign → quote.scheduled; complete → quote.completed; cancel → quote.open

**Validation**
- `pnpm vitest run` → 100% pass
- Property test exercises >50 random scenarios in < 5s

**Commit**: `test: harness layer 4 — concurrency + lifecycle + boundary`

---

## Phase 7 — ESLint plugin (0.5h)

**Files**
- `eslint-plugin-sched/package.json`
- `eslint-plugin-sched/index.ts` — exports `rules`
- `eslint-plugin-sched/rules/no-prisma-findmany-without-take.ts`
- `eslint-plugin-sched/rules/no-prisma-deep-include.ts`
- `eslint-plugin-sched/rules/no-raw-query-in-handler.ts`
- `eslint-plugin-sched/rules/require-transaction-on-create-then-read.ts`
- `eslint-plugin-sched/tests/*.test.ts` — RuleTester per rule (good case + bad case)
- `eslint.config.ts` — wire up plugin, set rules to `error`

**Validation**
- `pnpm vitest run eslint-plugin-sched` → all rule tests pass
- `pnpm lint` against the actual codebase reports zero offenses (we wrote it correctly, the rules confirm)

**Commit**: `feat(lint): custom ESLint plugin (4 rules) — inspired by carsage`

---

## Phase 8 — CI (0.25h)

**Files**
- `.github/workflows/ci.yml`

**Pipeline steps**
1. `pnpm install --frozen-lockfile`
2. `pnpm typecheck`
3. `pnpm lint` (incl. plugin)
4. `pnpm vitest run`
5. `pnpm prisma migrate diff --exit-code` (against shadow DB)
6. `pnpm build`

**Validation**: workflow file lints cleanly (`actionlint` if available); push to a branch and confirm green run.

**Commit**: `ci: GitHub Actions workflow — typecheck + lint + tests + migration drift + build`

---

## Phase 9 — README + final pass (0.5h)

**Files**
- `README.md` — narrative order:
  1. Trade-offs lede (OpenAI Harness Engineering thesis + AI-generated code → harness as scaffolding)
  2. Six-layer harness summary (link out to HARNESS.md for depth)
  3. Architecture in 3 paragraphs (link out to ARCHITECTURE.md)
  4. Setup / run / test (3 commands)
  5. What I'd add with more time
  6. AI workflow notes — built with Claude Code under harness discipline; carsage attribution
- Cross-link sweep: every doc references companions; no orphan paragraphs

**Validation**
- Read README from a cold reader's perspective: does the first 60 seconds explain "why this codebase looks the way it does"?
- Confirm `docker compose up -d && pnpm install && pnpm prisma migrate deploy && pnpm dev` works from a clean clone

**Commit**: `docs: README — trade-off-led narrative + AI workflow notes`

---

## Definition of done

- [ ] All tests pass (`pnpm vitest run`)
- [ ] Lint clean (`pnpm lint`)
- [ ] Typecheck clean (`pnpm typecheck`)
- [ ] EXCLUDE constraint demonstrably enforced (property test + manual psql)
- [ ] `docker compose up -d && pnpm install && pnpm prisma migrate deploy && pnpm dev` produces a working app from a clean clone
- [ ] README explains decisions and trade-offs in trade-off-led order
- [ ] HARNESS.md, ARCHITECTURE.md, infra/README.md, db-schema.md cross-link cleanly
- [ ] `eslint-plugin-sched` 4 rules each have a passing RuleTester test
- [ ] CI workflow green on a real push

## Risk register

| Risk | Likelihood | Mitigation |
|---|---|---|
| testcontainers + Postgres first-run is slow on Windows | High | Cap Phase 6 startup attempt at 10 min; degrade to local Postgres + manual `prisma migrate reset` if needed |
| huashu-design output not directly translatable to Next.js + shadcn | Medium | Cap Phase 1 at 30 min; if direction not picked, ship Phase 5 with shadcn defaults |
| ESLint AST patterns subtle (e.g., variations of `findMany` call shape) | Medium | Keep each rule narrow + literal; explicitly out-of-scope: aliasing, dynamic property access |
| Prisma `migrate diff` flags drift between hand-written `0003` and schema | Low | Acknowledge in CI as expected; document in HARNESS.md if it occurs |

## Out of scope (explicit)

- Calendar UI for technicians (list view only)
- Real authentication (cookie + dropdown stub)
- WebSocket / SSE realtime updates (poll on focus is the upgrade path)
- Multi-tenant / Row-Level Security
- Real Terraform apply (stub only — see `infra/README.md`)
- Audit log / event sourcing
- LLM / agent features (`AI tools encouraged` interpreted as Claude Code permission, not feature directive)
- Production observability (Sentry, OpenTelemetry, CloudWatch)

## Commit cadence

One commit per phase, conventional format. Each commit message body answers two questions:
1. Why this change exists (one-line trade-off summary)
2. What harness layer it serves (or "foundation" for Phase 0/9)

Example:
```
feat(db): schema + EXCLUDE constraint + seeds

EXCLUDE GiST is the headline invariant; service layer cannot be trusted to
prevent overlap under concurrent load. Defends HARNESS Layer 1.
```
