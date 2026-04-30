# System Diagrams

Four SVG views of sched-notify, modelled with the **Structure-Behavior-Relation** lens:

- **Structure** — what components exist and where boundaries are
- **Behavior** — what each component does on input
- **Relation** — what flows between components and which arrows are which

| # | Diagram | Source of truth |
|---|---------|-----------------|
| 1 | [System architecture (L2)](#1-system-architecture-l2) | `src/app`, `src/lib` |
| 2 | [Entity-relationship](#2-entity-relationship) | `prisma/schema.prisma`, `prisma/migrations/0003_constraints` |
| 3 | [Scheduling & conflict detection](#3-scheduling--conflict-detection) | `src/app/api/jobs/route.ts`, `src/lib/services/assignment.ts` |
| 4 | [Notification dispatch (outbox)](#4-notification-dispatch-outbox) | `src/lib/notifications/outbox.ts`, `docs/ARCHITECTURE.md` §worker |

Arrow legend (used across diagrams 1, 3, 4):

- **Solid** `-->` — data flow / function call
- **Thick** `==>` — critical write path
- **Dotted** `-.->` — feedback / out-of-band poll

> Diagram source lives in `docs/diagrams/*.mmd` (Mermaid). To regenerate
> all four SVGs after editing: `make diagrams`.

---

## 1. System architecture (L2)

![System architecture diagram — Browser, Web tier, Service layer, Postgres, planned outbox worker](diagrams/01-architecture.svg)

- **Structure** — three tiers (Web / Service / Data) plus a planned out-of-process worker. The Service layer is the **only** path that mutates the DB; this is enforced by ESLint rule `require-transaction-on-create-then-read` and the `boundary-grep` test, not just convention.
- **Behavior** — Routes parse with Zod → check identity → open a `RepeatableRead` transaction → call exactly one service function → respond. RSC pages bypass the API and read through the service layer directly.
- **Relation** — Thick arrows mark write paths that go through `withTransaction`. The dotted arrow into Postgres is the planned poll loop documented in `docs/ARCHITECTURE.md:81` but not present in `src/`.

---

## 2. Entity-relationship

![ER diagram — Manager, Technician, Quote, Job, Notification with constraints called out per attribute](diagrams/02-erd.svg)

- **Structure** — Five tables; every mutable table carries `created_at` / `updated_at` / `deleted_at` for audit + soft-delete. `revision` on Job is the optimistic-concurrency token.
- **Behavior** — Three constraint families do the work the application **doesn't** have to: `EXCLUDE USING gist` rejects per-technician overlap, `CHECK end_at - start_at = 2h` pins job duration, partial unique indexes prevent active-row duplication while letting history accumulate.
- **Relation** — Job is the hub: every other entity is exactly one FK hop away. Notification is the only table with `ON DELETE CASCADE` — its rows are tied to the Job lifecycle, not to people.

---

## 3. Scheduling & conflict detection

![Sequence diagram — POST /api/jobs through Zod, auth, transaction, service, Postgres EXCLUDE; four alt branches for slot_taken, quote_already_assigned, stale_reference, success](diagrams/03-scheduling.svg)

- **Structure** — Five layers a request crosses: Zod (shape), Auth (identity), Transaction (atomicity), Service (business rules), DB (invariants). Each layer rejects at its own concern; nothing is duplicated.
- **Behavior** — The overlap check is **not** an `await tx.job.findMany(...)` followed by an `if`. It's the GiST EXCLUDE constraint refusing the INSERT. That's why the property-based test (`pnpm vitest run conflict.property`) can fire 30 random concurrent scenarios and still see zero overlaps — the application has no overlap-checking code that could race.
- **Relation** — The `alt/else/end` branches are the four observable outcomes of a single POST. All four conflict paths converge on `409` with a structured body the client can render without parsing strings.

---

## 4. Notification dispatch (outbox)

![Outbox dispatch — synchronous in-tx write side and planned drain side polling notification table via SKIP LOCKED](diagrams/04-outbox.svg)

- **Structure** — Two halves separated by the `notification` table. The table **is** the queue; no Redis, no SQS — just rows with `delivered_at IS NULL`. This is the transactional outbox pattern, which is why we never get a "job created but notification lost" scenario.
- **Behavior** — Write side runs inside the same `withTransaction` as the job mutation, so the row appears atomically with the business state. Drain side (planned) uses `FOR UPDATE SKIP LOCKED` so multiple workers can scale horizontally with no coordinator.
- **Relation** — The dotted feedback loop is the only out-of-band edge in the system. Solid edges are all in-process function calls; thick edges mark transactional INSERTs.

---

## How to update these diagrams

These diagrams live next to the code; keep them honest:

- ER changes → re-derive from `prisma/schema.prisma` + `prisma/migrations/0003_constraints/migration.sql`, edit `docs/diagrams/02-erd.mmd`, regen SVG
- New endpoint or service → update `01-architecture.mmd`, and `03-scheduling.mmd` if it's a new mutation
- New notification kind → check it against the `notification_kind_enum` CHECK and the union in `outbox.ts`, then update `04-outbox.mmd`

To preview locally without regenerating: open the `.svg` files directly in a
browser — they're standalone and self-contained.
