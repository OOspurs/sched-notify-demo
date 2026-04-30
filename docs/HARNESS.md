# Harness — Constraints That Catch Bad Code

## Why this exists

OpenAI's *Harness Engineering* essay[^1] argues that as more code becomes AI-generated, the bottleneck shifts from writing code to **constraining it**. The interesting work moves from "what should this function do" to "what guardrails make it impossible for this function to introduce technical debt."

This codebase is built on that thesis.

LLM-written code is structurally identical to the code a junior teammate writes when they don't yet know your invariants. Both need scaffolding that catches bad work at compile / test / DB time, not in production. Six layers, each addressing a *named* class of bug:

| Layer | Mechanism | Bug class it prevents |
|---|---|---|
| 1. DB invariants | `EXCLUDE` GiST, `CHECK`, FK, `NOT NULL` | Bypassed business rules |
| 2. Transaction discipline | `withTransaction`, single mutation surface | Read-after-write inconsistency, partial writes |
| 3. Type harness | Zod boundaries, branded IDs, strict TS | Wrong-ID-to-wrong-slot, unvalidated input |
| 4. Concurrency tests | Property-based + integration with real Postgres | Concurrent corruption, regression of Layer 1 |
| 5. Custom ESLint rules ⭐ | AST-level checks for N+1, unbounded queries, raw SQL | Bad SQL / performance debt |
| 6. CI gate | typecheck + lint + tests + migration dry-run | Any of the above slipping through |

[^1]: https://openai.com/index/harness-engineering/

## Inspiration

Layer 5 is inspired by my own production project **carsage**, which ships an `eslint-plugin-carsage` with 11 custom Prisma rules that have caught dozens of N+1, unbounded query, and non-transactional regressions across the team. The 4 rules in this take-home are a focused subset, **rewritten from scratch** for clarity and lighter framing.

This is not a green-field idea — it is a battle-tested pattern, scaled down to fit a 5-hour exercise.

---

## Layer 1 — DB invariants

The database is the source of truth. Every constraint that *can* live there *should* live there, because it can be bypassed by no application code, including future agent-written code.

| Invariant | Mechanism | Bad PR it catches |
|---|---|---|
| No overlapping jobs per technician | `EXCLUDE USING gist (technician_id WITH =, tstzrange(start_at, end_at) WITH &&)` | "I'll just check it in app code" |
| Job duration is exactly 2h | `CHECK (end_at - start_at = interval '2 hours')` | "Let me silently change default duration" |
| `start_at < end_at` | `CHECK` | "The form validator is enough" |
| Status enum | `CHECK status IN ('scheduled', 'completed', 'cancelled')` + TS enum | "Adding a 'pending' state casually" |
| FK with explicit `ON DELETE` | `ON DELETE RESTRICT` | "Delete a manager and orphan their jobs" |

**Trade-off** — the migration file is ~40 lines longer than a permissive schema. In return: the constraint cannot be bypassed by code, only by reviewing a schema migration.

**What lives in DB vs application** — the DB layer holds only invariants that *only* DB can enforce: concurrent overlap (`EXCLUDE`), cross-row uniqueness (partial unique indexes), and declarative one-shot checks (`CHECK`). State transitions (`scheduled → completed`), cross-table sync (`quote.status` follows `job.status`), and `updated_at` maintenance live in the service layer (Layer 2) plus Prisma's `@updatedAt`. Putting them in DB triggers would duplicate the same logic in PL/pgSQL and add hidden control flow; the boundary-grep harness test in Layer 2 already proves services are the sole writers, so the trigger duplication carries no extra safety in this codebase. The principle is: **DB enforces what only DB can enforce; application enforces what application can enforce well**.

**Future hardening (not in scope for the take-home)**:
- **If non-Prisma writers are introduced** (raw SQL, backfill scripts, a second ORM, replication), port the state machine and `quote.status` sync to `BEFORE UPDATE` and `AFTER INSERT/UPDATE` triggers respectively. The "DB enforces only what only DB can enforce" rule shifts as soon as the application layer is no longer the only writer.
- `pg_stat_statements` baselines + `EXPLAIN ANALYZE` snapshot tests for critical queries
- Migration safety check — block migrations that take a global lock on hot tables
- Per-tenant constraints via Postgres row-level security

---

## Layer 2 — Transaction discipline

Every mutation flows through `lib/services/`. Every service function takes a `tx` parameter and never opens its own transaction. API handlers are the only callers of `withTransaction()`. Notification rows are written *inside the same transaction* as the job mutation that triggers them — atomic, no lost notifications, no orphan notifications.

```ts
// API handler
return withTransaction(async (tx) => {
  const job = await assignmentSvc.create(tx, input);
  await outbox.write(tx, { kind: 'job_assigned', job_id: job.id });
  return job;
});
```

**Enforcement**:
- Convention enforced by directory layout (services/ is the only writer)
- ESLint rule `no-prisma-mutations-outside-services` (planned for Layer 5 expansion)
- A boundary-grep test in `tests/boundary-grep.test.ts` fails CI if `prisma.{x}.{create,update,delete}` appears outside `lib/services/`

**Trade-off** — API handlers are slightly more verbose (always wrap in `withTransaction`). In return: any service function's signature tells you whether it is transactional.

**Future hardening**:
- Promote the boundary-grep gate to a real ESLint rule
- Cross-service workflows: advisory locks (`pg_advisory_xact_lock(tech_id)`)

---

## Layer 3 — Type harness

Catch wrong-shape data at compile time, not at runtime. Three mechanisms:

1. **Zod at every boundary** — request body, response body, env vars, agent tool I/O (when added).
2. **Branded IDs** — `TechnicianId`, `ManagerId`, `QuoteId`, `JobId` are nominally distinct types. Passing a `ManagerId` where a `TechnicianId` is expected is a TS error.
3. **Strict TS** — `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. ESLint forbids `any`.

```ts
// lib/db/ids.ts
export type TechnicianId = string & { readonly __brand: 'TechnicianId' };
export type ManagerId    = string & { readonly __brand: 'ManagerId' };
// ...
```

**Trade-off** — slight friction at boundaries (Zod schemas, ID constructors). In return: refactors are diff-checked by the type system, not by hand.

**Future hardening**:
- OpenAPI generation from Zod schemas → typed client SDK
- Runtime contract tests (request/response cross-check between client and server)

---

## Layer 4 — Concurrency tests

The headline invariant — *no two non-cancelled jobs overlap for the same technician* — must hold under arbitrary concurrent load. Two tests:

**Property-based test** (`tests/conflict.property.test.ts`)

```ts
import fc from 'fast-check';

test.prop([fc.array(slotArbitrary, { minLength: 5, maxLength: 50 })])(
  'no overlapping jobs ever exist for the same technician',
  async (proposed) => {
    await Promise.allSettled(
      proposed.map(p => POST('/api/jobs', p))
    );
    const overlaps = await prisma.$queryRaw`
      SELECT 1 FROM jobs j1 JOIN jobs j2
        ON j1.id < j2.id
       AND j1.technician_id = j2.technician_id
       AND tstzrange(j1.start_at, j1.end_at) && tstzrange(j2.start_at, j2.end_at)
      WHERE j1.status <> 'cancelled' AND j2.status <> 'cancelled'`;
    expect(overlaps).toHaveLength(0);
  }
);
```

This is the most important test in the suite. It proves the invariant holds under random concurrent submission, not just for the cases I happened to think of.

**Example test** (`tests/conflict.example.test.ts`) — a focused two-request race for narrative clarity in code review.

Tests run against real Postgres via `testcontainers`. Mocks are forbidden in this layer because the invariant is a DB-level constraint; mocking the DB lies about the system under test.

**Trade-off** — property test runs ~2 seconds (vs ~50ms for an example-based test). In return: structural guarantee under arbitrary load, not just example-based confidence.

**Future hardening**:
- Stateful property tests: model the full lifecycle (assign → complete → cancel) and assert invariants hold across state transitions
- Chaos: kill the outbox worker mid-dispatch, assert idempotency
- Long-running soak test in CI nightly

---

## Layer 5 — Custom ESLint rules ⭐

The headline harness for "bad SQL / N+1 / performance debt." Four AST-level rules. Each one redlines a specific known footgun **in the editor**, before the code is even committed.

| Rule | What it catches | Inspired by carsage |
|---|---|---|
| `no-prisma-findmany-without-take` | `prisma.x.findMany()` without a `take` clause | direct port (rewritten) |
| `no-prisma-deep-include` | `include` nesting depth ≥ 3 (cartesian risk) | direct port (rewritten) |
| `no-raw-query-in-handler` | `$queryRaw`/`$executeRaw` outside `lib/db/` | direct port (rewritten) |
| `require-transaction-on-create-then-read` | `findUnique()` after `create()` not in same `$transaction` | direct port (rewritten) |

**Why these four specifically** — the spec demands no overlapping jobs (defended by Layer 1) and a notification flow that reads-after-create (defended by `require-transaction-on-create-then-read`). The other two are general-purpose performance and architecture-boundary checks that cost almost nothing to enforce and prevent the largest category of "AI-written code that scales badly."

**Trade-off** — ~150 LOC of plugin code + 4 rule tests. In return: editor-time feedback for the most common Prisma footguns. Catches issues during typing, not during PR review.

**Future hardening (carsage rules we did *not* port)**:
- `no-offset-pagination-large-tables`
- `no-unbounded-deleteMany` / `no-unbounded-updateMany`
- `no-prisma-delete` (force soft-delete via status field)
- `require-revision-in-update` (optimistic concurrency)
- `no-prisma-raw-queries` (broader than handler-only ban)
- `no-raw-string-interpolation` (SQL injection guard)

---

## Layer 6 — CI gate

`.github/workflows/ci.yml` runs on every PR and blocks merge on failure:

1. `pnpm typecheck`
2. `pnpm lint` — including the custom plugin from Layer 5
3. `pnpm vitest run` — including the property test from Layer 4
4. `pnpm prisma migrate diff --exit-code` — schema/migration drift
5. `pnpm build` — Next.js build success

**Trade-off** — ~3–5 min CI time per PR. In return: any breach of Layers 1–5 blocks merge.

**Future hardening**:
- Coverage gate at 80%
- Bundle size gate (size-limit / next-bundle-analyzer)
- Visual regression suite (Playwright + Percy/Chromatic)
- LLM eval suite when agentic features land
- Deploy job — see [infra/README.md](../infra/README.md) for the production target topology

---

## How to test the harness yourself

```bash
make harness    # runs the full chain, writes HARNESS_REPORT.md
```

`HARNESS_REPORT.md` is machine-readable. AI-readable feedback loops are explicit by design — an AI commits code → reads `HARNESS_REPORT.md` → fixes → re-runs `make harness`. This pattern is borrowed from carsage, where it has been the daily driver for AI-assisted contributions.

---

## A note on what this is *not*

This is a take-home, not a production codebase. The harness is **demonstrative**, not exhaustive. Five-hour exercises and full hardening are different conversations. What this repo proves is:

- I think about constraints before writing code.
- I have shipped this pattern in production (see carsage).
- The smallest harness that fits this exercise still has to be load-bearing — every layer above prevents a *specific named* class of bug, not "good practices in general."

Adding a layer means committing to a maintenance cost. Adding a rule means committing to a false-positive budget. Skipping a layer means accepting a bug class. This document is the trade-off ledger.
