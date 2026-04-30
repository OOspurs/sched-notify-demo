# Requirements Traceability Matrix (RTM)

> Maps every requirement in [prd.md](./prd.md) to the implementing files, the verifying test, the harness layer it serves, and current status. Source for status: implementation plans in [docs/exec-plans/](../exec-plans/).
>
> One row per requirement. If a requirement is split across files, list all of them.

## Legend

- **Status**: `done` · `in-progress` · `planned` · `out-of-scope`
- **Harness**: which HARNESS.md layer ([1–6](../../HARNESS.md)) this requirement leans on for invariant enforcement; `—` if N/A.
- **Phase**: which exec-plan owns the implementation. See [docs/exec-plans/](../exec-plans/).

---

## Functional requirements

### Data model (FR-DM)

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| FR-DM-01 | Five entities: Manager, Technician, Quote, Job, Notification | PRD §5.1 | `prisma/schema.prisma` · [db-schema.md](../generated/db-schema.md) | `tests/setup.ts` (migrations apply) | 1 | 02 | planned |
| FR-DM-02 | Job belongs to exactly one Manager + Technician + Quote | PRD §5.1 | `schema.prisma` FKs · `migration 0003_constraints.sql` | `tests/lifecycle.test.ts` | 1 | 02 | planned |
| FR-DM-03 | Quote has lifecycle status (`open` / `scheduled` / `completed` / `cancelled`) | PRD §5.1 | `schema.prisma` · `0003_constraints.sql` (CHECK) | `tests/quote-status-sync.test.ts` | 1 | 02 | planned |
| FR-DM-04 | Notification has polymorphic `(recipient_type, recipient_id)` | PRD §5.1 | `schema.prisma` · `0003_constraints.sql` (CHECK) | `tests/notifications.test.ts` | 1 | 02 | planned |
| FR-DM-05 | All entities have UUID PK + standard audit fields (`created_at`, `updated_at`, `deleted_at`, `created_by`, `updated_by`) | PRD §5.1 | `schema.prisma` (`@updatedAt` decorator) | `tests/setup.ts` | — | 02 | planned |

### Assignment flow (FR-AF)

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| FR-AF-01 | Manager can list unscheduled quotes | PRD §5.2 | `src/lib/services/quotes.ts::listOpenQuotes` · `app/api/quotes/route.ts` · `app/dispatch/page.tsx` | `tests/lifecycle.test.ts` | 2 | 03, 04, 05 | planned |
| FR-AF-02 | Manager picks tech + date + start; duration auto = 2h | PRD §5.2 | `src/lib/validators.ts::AssignJobInput` · `dispatch-client.tsx` form | UI manual | 3 | 04, 05 | planned |
| FR-AF-03 | Submit → 201 (success) or 409 (conflict) | PRD §5.2 | `app/api/jobs/route.ts` POST handler · `assignQuote` service | `tests/conflict.example.test.ts` | 1, 2 | 03, 04 | planned |
| FR-AF-04 | Conflict UI shows technician's day with both existing job + requested slot | PRD §5.2 | `components/day-bar.tsx` (huashu-design lifted) | UI manual | — | 05 | planned |

### Conflict prevention (FR-CP)

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| FR-CP-01 | No two non-cancelled jobs overlap for same technician | PRD §5.3 | `EXCLUDE USING gist` in `0003_constraints.sql` | `tests/conflict.property.test.ts` ⭐ + `tests/conflict.example.test.ts` | **1, 4** | 02, 06 | planned |
| FR-CP-02 | Enforcement is at DB level, not application code | PRD §5.3 | `0003_constraints.sql` | `tests/conflict.property.test.ts` (asserts post-state has no overlap under random concurrent load) | **1, 4** | 02, 06 | planned |
| FR-CP-03 | Conflict surfaces as 409 with structured payload | PRD §5.3 | `assignQuote` catches Prisma error code `23P01` → throws `ConflictError` → handler returns 409 | `tests/conflict.example.test.ts` | 2 | 03, 04 | planned |

### Job lifecycle (FR-JL)

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| FR-JL-01 | Job states: `scheduled` / `completed` / `cancelled` | PRD §5.4 | `0003_constraints.sql` CHECK | `tests/lifecycle.test.ts` | 1 | 02 | planned |
| FR-JL-02 | Technician marks scheduled → completed | PRD §5.4 | `src/lib/services/jobs.ts::completeJob` · `app/api/jobs/[id]/complete/route.ts` | `tests/lifecycle.test.ts` | 2 | 03, 04 | planned |
| FR-JL-03 | Manager cancels scheduled → cancelled (backend supported, UI deferred) | PRD §5.4 | `src/lib/services/assignment.ts::cancelJob` (no UI hook) | `tests/lifecycle.test.ts` | 2 | 03 | planned |
| FR-JL-04 | Illegal transitions rejected with `409 illegal_transition` | PRD §5.4 | `completeJob` checks `status` before update; throws `ConflictError` | `tests/lifecycle.test.ts` (4 illegal-transition cases) | 2 | 03, 06 | planned |
| FR-JL-05 | `quote.status` syncs with `job.status` in same transaction | PRD §5.4 | `assignQuote` / `completeJob` / `cancelJob` services include `tx.quote.update` | `tests/quote-status-sync.test.ts` | 2 | 03, 06 | planned |

### Notifications (FR-NT)

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| FR-NT-01 | Job created → notify technician | PRD §5.5 | `assignQuote` calls `outbox.writeNotification` (kind: `job_assigned`) | `tests/notifications.test.ts` | 2 | 03, 06 | planned |
| FR-NT-02 | Job updated → notify technician | PRD §5.5 | (rescheduling endpoint deferred to optional; outbox event `job_updated` defined) | `tests/notifications.test.ts` | 2 | 03, 06 | planned |
| FR-NT-03 | Job completed → notify manager | PRD §5.5 | `completeJob` calls `outbox.writeNotification` (kind: `job_completed`, recipientType: `manager`) | `tests/notifications.test.ts` | 2 | 03, 06 | planned |
| FR-NT-04 | Notification atomic with job mutation | PRD §5.5 | Same `tx` passed to outbox.write inside service tx | `tests/notifications.test.ts` (rollback discards both) | **2** | 03, 06 | planned |
| FR-NT-05 | Worker polls + delivers via `FOR UPDATE SKIP LOCKED` | PRD §5.5 | `src/workers/outbox.ts` standalone Node process | manual | — | 03, 05 | planned |

---

## Non-functional requirements

| ID | Requirement | Source | Implementation | Test | Harness | Phase | Status |
|---|---|---|---|---|---|---|---|
| NFR-PERF-01 | Hot-path queries use leftmost index columns | PRD §6 | partial indexes in `0003_constraints.sql` | manual `EXPLAIN` review | — | 02 | planned |
| NFR-PERF-02 | "List unscheduled quotes" is single-table partial index lookup | PRD §6 | `idx_quote_open` partial B-tree | manual | — | 02 | planned |
| NFR-PERF-03 | No `findMany` without `take` (unbounded queries forbidden) | NFR | `eslint-plugin-sched/rules/no-prisma-findmany-without-take` | per-rule RuleTester test | **5** | 07 | planned |
| NFR-PERF-04 | No `include` deeper than 2 levels (cartesian explosion guard) | NFR | `eslint-plugin-sched/rules/no-prisma-deep-include` | per-rule RuleTester test | **5** | 07 | planned |
| NFR-SEC-01 | All API bodies Zod-validated | PRD §6 | `src/lib/validators.ts` + handler `parse()` | per-handler test | 3 | 04 | planned |
| NFR-SEC-02 | No raw SQL in handlers | PRD §6 | `eslint-plugin-sched/rules/no-raw-query-in-handler` | per-rule RuleTester test | **5** | 07 | planned |
| NFR-SEC-03 | No `any` in source | PRD §6 | `tsconfig` strict + ESLint `no-explicit-any: error` | `pnpm tsc --noEmit` + `pnpm lint` | 3 | 01, 07 | planned |
| NFR-SCALE-01 | UUID PKs everywhere (shard-friendly) | PRD §6 | `schema.prisma` `@default(uuid())` | — | — | 02 | planned |
| NFR-SCALE-02 | Polymorphic notification recipient (no cross-shard FK) | PRD §6 | `notification.recipient_type + recipient_id`; CHECK constraint, no FK | `tests/notifications.test.ts` | — | 02 | planned |
| NFR-MAINT-01 | All DB mutations flow through `lib/services/` | PRD §6 | `withTransaction` + service-layer convention | `tests/boundary-grep.test.ts` | **2** | 03, 06 | planned |
| NFR-MAINT-02 | Headline invariant property-tested under concurrent load | PRD §6 | `tests/conflict.property.test.ts` | (the test itself) | **4** | 06 | planned |
| NFR-MAINT-03 | 100% test coverage on headline paths | PRD §6 | conflict + lifecycle + notification + sync test files | `pnpm vitest --coverage` | 4 | 06 | planned |
| NFR-MAINT-04 | Branded ID types prevent slot-confusion bugs | NFR | `src/lib/db/ids.ts` | TS compile-time | **3** | 03 | planned |
| NFR-MAINT-05 | `require-transaction-on-create-then-read` | NFR | `eslint-plugin-sched/rules/require-transaction-on-create-then-read` | per-rule RuleTester test | **5** | 07 | planned |
| NFR-OBS-01 | Structured typed errors | PRD §6 | `src/lib/errors.ts` (`ConflictError`, `NotFoundError`, etc.) | per-handler test | 3 | 03, 04 | planned |
| NFR-DEV-01 | `docker compose up && pnpm dev` works on clean clone | PRD §6 | `docker-compose.yml` + `Makefile::dev` | manual on fresh clone | — | 01 | planned |
| NFR-DEV-02 | `make harness` runs full check chain | PRD §6 | `Makefile::harness` + `scripts/harness.ts` | manual | **6** | 01, 08 | planned |

---

## Optional extensions (per spec brief)

| ID | Requirement | Source | Implementation | Status |
|---|---|---|---|---|
| OPT-01 | Technician schedule UI | spec optional | `app/schedule/page.tsx` (list view + day-at-a-glance bar) | **planned (in scope)** |
| OPT-02 | Concurrency handling | spec optional | `EXCLUDE` + `withTransaction(RepeatableRead)` + property test | **planned (in scope)** |
| OPT-03 | Improved UX | spec optional | Conflict timeline · up-next hero · filter pills | **planned (in scope)** |
| OPT-04 | Event-driven notification design | spec optional | Outbox pattern + separate worker process | **planned (in scope)** |

---

## Out of scope

| ID | Item | Source | Why omitted |
|---|---|---|---|
| OOS-01 | Real authentication / OAuth | PRD §3 | Stub auth; budget |
| OOS-02 | Calendar UI for technicians | PRD §3 | List view sufficient; calendar is a separate effort |
| OOS-03 | WebSocket / SSE | PRD §3 | Manual refresh / polling on focus; not in spec |
| OOS-04 | Multi-tenant / RLS | PRD §3 | Single org assumed |
| OOS-05 | Real AWS Terraform apply | PRD §3 | Illustrative stub only |
| OOS-06 | Audit log / event sourcing | PRD §3 | Future hardening |
| OOS-07 | LLM / agent features | PRD §3 | "AI tools encouraged" = Claude Code permission, not feature directive |

---

## Coverage summary

| Category | Count | Covered by tests |
|---|---|---|
| Functional (FR-*) | 19 | 19 |
| Non-functional (NFR-*) | 17 | 13 (rest manual) |
| Optional (OPT-*) | 4 | covered by FR-* tests where overlapping |
| Out of scope (OOS-*) | 7 | n/a |
| **Total in scope** | **40** | **32 with automated tests** |

Every harness layer maps to ≥ 1 test (Layer 1 → DB constraint tests · Layer 2 → boundary-grep · Layer 3 → tsc + lint · Layer 4 → property test · Layer 5 → per-rule RuleTester · Layer 6 → CI workflow itself).

---

## Maintenance

When a requirement is added or changed:
1. Update `prd.md` first (source of truth for *what*)
2. Update this matrix to map the new requirement to a phase + file + test
3. Update the relevant `docs/exec-plans/0X-*.md` with implementation details
4. If the change is mid-implementation, also update `docs/PLANS.md` time budget

When status changes (`planned → in-progress → done`), update the row inline. Status drift is a CI gate candidate (future hardening).
