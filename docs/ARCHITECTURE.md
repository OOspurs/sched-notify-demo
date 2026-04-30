# Architecture

> Service Scheduling & Notification System — full-stack take-home demo
> Stack: Next.js 15 (App Router) · TypeScript · Prisma · Postgres 16

## TL;DR

Multi-manager dispatch of unscheduled quotes onto technician calendars, with:

- **DB-level conflict prevention** — Postgres `EXCLUDE` GiST constraint on `(technician_id, tstzrange(start_at, end_at))`. Atomic, race-free, bypass-impossible.
- **Outbox-pattern notifications** — notification rows written in the same transaction as the job mutation. A separate worker process delivers (logs).
- **Single mutation surface** — services own all writes; API handlers wrap them in `withTransaction`. Read-after-write is always same-transaction.
- **Property-tested under concurrent load** — fast-check generates random concurrent assignments; the post-state must contain zero overlapping ranges.

The harness layers that protect this design from regression live in [HARNESS.md](./HARNESS.md). This doc covers **what was built**; HARNESS.md covers **how it stays correct as the team grows**.

---

## Data Model

```
            ┌──────────┐         ┌────────────┐
            │ Manager  │         │ Technician │
            └─────┬────┘         └─────┬──────┘
                  │ creates             │ owns
                  ▼                     ▼
            ┌──────────┐         ┌────────────┐
            │  Quote   │ ◀──┐    │    Job     │
            └──────────┘    └────│ FK quote   │
                                 │ FK tech    │
                                 │ FK manager │
                                 │ start_at   │
                                 │ end_at     │
                                 │ status     │
                                 └─────┬──────┘
                                       │ 1:N (within-tx writes)
                                       ▼
                                 ┌──────────────┐
                                 │ Notification │ ◀── outbox worker polls
                                 └──────────────┘
```

Hard rules at the schema level (enforced in DB, see HARNESS.md Layer 1):
- A `Job` MUST belong to exactly one `Technician`, `Quote`, `Manager`.
- `end_at - start_at = interval '2 hours'` (CHECK).
- No two non-cancelled `Job` rows for the same technician may have overlapping `[start_at, end_at)`. (EXCLUDE GiST).
- `status ∈ {scheduled, completed, cancelled}` (CHECK + TS enum).

---

## Request Flows

### Manager assigns a Quote

```
POST /api/jobs                       service                DB
  │ {quote, tech, start}                │                    │
  ├─ Zod validate ──────────────▶       │                    │
  │                                     ▼                    │
  │                              withTransaction ────▶ INSERT job
  │                                  ├─ INSERT outbox        │
  │                                  └─ COMMIT or            │
  │                                     SQLSTATE 23P01 ──────┘
  │ ◀─── 201 created ──── or ──── 409 conflict {window: ...}
```

### Technician completes a Job

```
POST /api/jobs/:id/complete          service                DB
  │                                     │                    │
  │                              withTransaction ────▶ UPDATE job
  │                                  ├─ INSERT outbox (manager notify)
  │                                  └─ COMMIT
  │ ◀─── 200 ────
```

### Outbox dispatch (separate worker process)

```
worker.ts (Node) ── 1s tick ──▶ SELECT * FROM notifications WHERE delivered_at IS NULL FOR UPDATE SKIP LOCKED LIMIT 50
                                  │
                                  ├── deliver (log)
                                  └── UPDATE delivered_at = now()
```

`SKIP LOCKED` makes the worker safe to scale horizontally without coordination.

---

## Module Layout

```
src/
├── app/                            # Next.js App Router
│   ├── dispatch/page.tsx           # manager view (RSC)
│   ├── schedule/page.tsx           # technician view (RSC)
│   └── api/
│       ├── quotes/route.ts
│       ├── jobs/route.ts
│       └── jobs/[id]/complete/route.ts
├── lib/
│   ├── db/
│   │   ├── client.ts               # Prisma client singleton
│   │   ├── transaction.ts          # withTransaction()
│   │   └── ids.ts                  # branded ID types
│   ├── services/                   # ⭐ ONLY place that mutates DB
│   │   ├── assignment.ts
│   │   └── jobs.ts
│   ├── notifications/
│   │   └── outbox.ts               # write inside caller's tx
│   ├── auth.ts                     # cookie-based current_user
│   └── validators.ts               # Zod schemas (request/response)
├── workers/
│   └── outbox.ts                   # standalone Node process
prisma/
├── schema.prisma                   # Prisma model
├── migrations/
│   └── 0001_init/
│       ├── migration.sql           # Prisma-generated
│       └── 0002_constraints.sql    # ⭐ hand-written (EXCLUDE + CHECK)
└── seed.ts
tests/
├── conflict.property.test.ts       # ⭐ fast-check
├── conflict.example.test.ts
├── lifecycle.test.ts
├── notifications.test.ts
└── boundary-grep.test.ts           # service-only-mutates gate
eslint-plugin-sched/                # ⭐ Layer 5 (inspired by carsage)
└── rules/
    ├── no-prisma-findmany-without-take.ts
    ├── no-prisma-deep-include.ts
    ├── no-raw-query-in-handler.ts
    └── require-transaction-on-create-then-read.ts
infra/                              # see infra/README.md
.github/workflows/ci.yml            # Layer 6
```

---

## Stack & rationale

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 15 App Router | per spec |
| Language | TypeScript strict | type harness (Layer 3) requires it |
| ORM | Prisma | team-stack alignment + Layer 5 ESLint rules target Prisma AST |
| DB | Postgres 16 | EXCLUDE GiST is non-negotiable for Layer 1 |
| Migrations | Prisma + hand-written SQL | EXCLUDE constraint goes in `0002_constraints.sql` (documented escape hatch) |
| API | REST Route Handlers | testable via curl, demonstrable in README |
| Validation | Zod | shared schemas at every boundary |
| UI | shadcn/ui + Tailwind | zero runtime cost, copy-in components |
| Tests | Vitest + testcontainers/postgres + fast-check | real DB, property-based concurrency |
| Lint | ESLint + custom plugin | Layer 5 |
| Local | docker compose | see [infra/README.md](../infra/README.md) |
| Auth | cookie-based current_user stub | not in spec |

---

## What's not in scope

- Real authentication / OAuth — stub via cookie + dropdown (`/auth.ts`).
- Calendar UI — list view only.
- WebSocket / SSE — manual refresh (poll on focus is the upgrade path).
- Multi-tenant boundaries — single org assumed.
- Audit log / event sourcing — out of scope; flagged in HARNESS.md as future hardening.
