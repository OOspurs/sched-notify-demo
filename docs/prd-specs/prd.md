# Product Requirements Document

| | |
|---|---|
| **Title** | Service Scheduling & Notification System |
| **Source** | Take-home exercise brief (Full-Stack Developer, agentic role) |
| **Audience** | Reviewer / hiring panel for an agentic full-stack role |
| **Author** | Implementer (with Claude Code assistance) |
| **Status** | Draft v1 — formalized from take-home brief |
| **Companion docs** | [ARCHITECTURE.md](../../ARCHITECTURE.md) · [HARNESS.md](../../HARNESS.md) · [docs/generated/db-schema.md](../generated/db-schema.md) · [rtm.md](./rtm.md) |

---

## 1. Background

A field-service company runs jobs assigned by office managers to traveling technicians. Multiple managers operate concurrently and must avoid double-booking a technician's calendar. Today the team uses spreadsheets + a group chat — race conditions are weekly and customer-facing.

The take-home builds an end-to-end system that captures the smallest correct version of this workflow, with an emphasis on **how it's engineered to stay correct** as the team and codebase grow.

## 2. Goals

| Goal | Measure of success |
|---|---|
| Multiple managers can assign quotes without ever double-booking a technician | 0 overlapping jobs per technician under concurrent load (property-tested) |
| Technician sees their own day at a glance and can mark jobs complete | Manual UAT on `/schedule` |
| Notifications fire on job lifecycle events with at-least-once delivery | Outbox pattern, no orphans on failure |
| Codebase resists future regressions from human or AI contributors | Six-layer harness; CI gate blocks merge on any layer breach |

## 3. Non-Goals

| Out of scope | Why |
|---|---|
| Real authentication / OAuth | Stub via cookie + role dropdown; documented in PRD §7 |
| Calendar UI for technicians | List view ships; calendar deferred |
| Realtime push (WebSocket / SSE) | Manual refresh / polling on focus |
| Multi-tenant boundaries | Single org assumed |
| Real AWS deployment | `infra/terraform/` is illustrative stub |
| Audit log / event sourcing | Future hardening |
| LLM / agent features | Outside spec; "AI tools encouraged" interpreted as Claude Code permission, not feature directive |

## 4. Personas

### P1 — Manager
Office staff who receives customer quote requests and assigns them to technicians. Operates in parallel with other managers. Cares about: speed of assignment, visibility into which technicians are free, immediate feedback on conflicts.

### P2 — Technician
Field worker with a daily schedule of 2-hour service windows. Cares about: knowing today's plan, marking jobs done, getting notified when something is added or changed.

(Future persona: P3 — Customer; out of scope.)

## 5. Functional Requirements

### 5.1 Data model

The system models **five entities**:

| Entity | Description |
|---|---|
| Manager | Has name, email; can assign quotes |
| Technician | Has name, email; has a calendar |
| Quote | Has title, customer, description; lifecycle status (`open` → `scheduled` → `completed` / `cancelled`) |
| Job | The act of assigning a Quote to a Technician at a specific 2h window. Belongs to exactly one Manager (assigner), one Technician, one Quote |
| Notification | Outbox event: kind, recipient (polymorphic: manager or technician), payload, delivery status |

Schema-level invariants live in [db-schema.md](../generated/db-schema.md).

### 5.2 Assignment flow (Manager)

- **FR-AF-01**: Manager can list all unscheduled quotes (filtered by `quote.status = 'open'`).
- **FR-AF-02**: Manager selects a quote, picks a technician, picks a date and start time. Job duration is fixed at 2 hours (end time auto-derived).
- **FR-AF-03**: On submit, the system either creates a Job (returns 201) or rejects with a structured 409 conflict response (see §5.3).
- **FR-AF-04**: On conflict, the UI displays the technician's day with the existing-job slot and the requested slot both visible — the manager can immediately pick another window without re-fetching.

### 5.3 Conflict prevention

- **FR-CP-01**: No two non-cancelled jobs may have overlapping `[start_at, end_at)` windows for the same technician.
- **FR-CP-02**: Enforcement is at the **database level** (`EXCLUDE USING gist` constraint), not application code. This invariant must hold under concurrent load with no application-level coordination.
- **FR-CP-03**: Conflict failure surfaces to API as `409` with `{ error: 'slot_taken', technicianId, window }` payload.

### 5.4 Job lifecycle (Technician)

- **FR-JL-01**: Job has three states: `scheduled` (initial), `completed` (terminal), `cancelled` (terminal).
- **FR-JL-02**: Technician can transition their own scheduled job to `completed`.
- **FR-JL-03**: Manager can transition a scheduled job to `cancelled` (out of scope for UI in v1; backend supports it).
- **FR-JL-04**: Illegal transitions (e.g., `completed → scheduled`) are rejected with `409 illegal_transition`.
- **FR-JL-05**: `quote.status` mirrors `job.status` lifecycle (open ↔ scheduled ↔ completed) — sync enforced by service layer in same transaction as job mutation.

### 5.5 Notifications

- **FR-NT-01**: When a job is created, a notification is queued for the technician.
- **FR-NT-02**: When a job's window changes (reschedule), a notification is queued for the technician.
- **FR-NT-03**: When a job is marked `completed`, a notification is queued for the manager who assigned it.
- **FR-NT-04**: Notifications are written **inside the same transaction** as the job mutation that triggers them — atomic, no orphans, no lost messages.
- **FR-NT-05**: A separate worker process polls the notification table (`FOR UPDATE SKIP LOCKED LIMIT 50`) and "delivers" by logging. Delivery is idempotent.

## 6. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| **NFR-PERF-01** | Performance | All hot-path queries use the leftmost columns of an existing index; no full-table scans |
| **NFR-PERF-02** | Performance | Dispatch view ("list unscheduled quotes") is a single-table partial index lookup, not an antijoin against `job` |
| **NFR-SEC-01** | Security | All API request bodies validated by Zod at the boundary; no `any` types in handlers |
| **NFR-SEC-02** | Security | No raw SQL string interpolation in application code (enforced by ESLint `no-prisma-raw-queries`) |
| **NFR-SCALE-01** | Scalability | Schema is forward-compatible with sharding: UUID PKs everywhere; polymorphic `notification.recipient_id` (no cross-shard FK) |
| **NFR-MAINT-01** | Maintainability | All DB mutations flow through `lib/services/` (single mutation surface). Enforced by boundary-grep test |
| **NFR-MAINT-02** | Maintainability | Critical invariant (no overlap) is property-tested under random concurrent load (≥30 scenarios) |
| **NFR-MAINT-03** | Maintainability | Test coverage of headline path is 100% (conflict, lifecycle, notification atomicity, status sync) |
| **NFR-OBS-01** | Observability | Structured errors (typed `ConflictError`, `NotFoundError`) carry machine-readable codes |
| **NFR-DEV-01** | Developer experience | `docker compose up && pnpm dev` brings up the full stack from a clean clone in < 2 minutes |
| **NFR-DEV-02** | Developer experience | `make harness` runs the full check chain (typecheck + lint + tests + migration drift) and writes a machine-readable report |

## 7. Trade-off Decisions

This section documents deliberate scope decisions that depart from a hypothetical production version. Each has its rationale here and in [HARNESS.md](../../HARNESS.md).

| Decision | Trade-off |
|---|---|
| Stub auth (cookie + dropdown) | Real OAuth would consume 1+ hour of the 5h budget; v1 uses a non-secure stub clearly documented |
| Service-layer state machine (no DB triggers) | DB enforces only what only DB can enforce (overlap, cross-row uniqueness); state transitions are application-layer for testability and clarity |
| Polymorphic `notification.recipient_id` | No cross-shard FK headache when sharding becomes necessary; trade-off is no DB-level recipient existence enforcement |
| `quote.status` stored + service-synced | Indexed dispatch lookup vs. antijoin against `job` for the highest-frequency read path |
| 4 ESLint rules (not 11 from carsage) | Diminishing returns; the 4 chosen each defend a *named* class of bug present in the spec flows |
| Calendar UI deferred | List view satisfies spec; calendar is in optional extensions |
| No Terraform apply | Stub demonstrates target topology; real infra is a separate engineering exercise |

## 8. Optional Extensions (per spec)

The take-home brief lists these as optional. Status:

| Extension | Status |
|---|---|
| Technician schedule UI (calendar or list) | **Implemented as list** with day-at-a-glance bar |
| Concurrency handling | **Implemented at DB level** (EXCLUDE GiST) + property test |
| Improved UX | **Implemented** — conflict timeline visualization, up-next hero on schedule |
| Event-driven notification design | **Implemented** — outbox pattern + separate worker process |

## 9. Success Metrics

The take-home is "successful" if a reviewer can:

1. Read the trade-off-led README in 60 seconds and understand *why* the codebase is shaped this way
2. Run `docker compose up && pnpm dev` and demo both the manager and technician flows from a clean clone
3. Trigger the conflict path and see the structured 409 → conflict timeline UX
4. Run `pnpm vitest run conflict.property` and see the structural concurrency guarantee in action
5. Read `HARNESS.md` and find every layer mapped to a *named* bug class with a documented trade-off

## 10. References

- Source brief: take-home exercise brief (not committed to this repo)
- Architecture: [ARCHITECTURE.md](../../ARCHITECTURE.md)
- Harness: [HARNESS.md](../../HARNESS.md)
- DDL: [docs/generated/db-schema.md](../generated/db-schema.md)
- Visual prototypes: [docs/design-docs/frontend/](../design-docs/frontend/)
- Implementation plan: [docs/PLANS.md](../PLANS.md) + [docs/exec-plans/](../exec-plans/)
- Requirements traceability: [rtm.md](./rtm.md)
- OpenAI thesis: https://openai.com/index/harness-engineering/
