# sched-notify

> Service scheduling & notification system — full-stack take-home demo.
> Built with Claude Code under harness discipline.

OpenAI's [*Harness Engineering*](https://openai.com/index/harness-engineering/) essay argues that as
more code becomes AI-generated, the bottleneck shifts from writing code to **constraining it**. The
interesting work moves from "what should this function do" to "what guardrails make it impossible for
this function to introduce technical debt."

This codebase is built on that thesis.

The spec is small (5 entities, 4 endpoints, 2 pages). The interesting work isn't the features — it's
the six harness layers that ensure those features stay correct as the team grows and as more code gets
written by AI. Every layer below addresses a *named* class of bug; every trade-off is documented;
every layer's cost is explicit.

---

## The harness in 90 seconds

| Layer | Mechanism | Bug class it prevents |
|---|---|---|
| 1. DB invariants | `EXCLUDE` GiST · `CHECK` · FK · partial unique | Bypassed business rules |
| 2. Transaction discipline | `withTransaction` + service single mutation surface | Read-after-write inconsistency |
| 3. Type harness | Zod boundaries · branded IDs · strict TS | Wrong-ID-to-wrong-slot |
| 4. Concurrency tests | Property-based + integration (real Postgres) | Concurrent corruption |
| 5. Custom ESLint plugin ⭐ | 4 AST-level rules | Bad SQL · N+1 · perf debt |
| 6. CI gate | typecheck + lint + tests + migration drift | Any of the above slipping through |

Full design rationale and trade-off ledger: [docs/HARNESS.md](./docs/HARNESS.md).

---

## Decisions & trade-offs

**The core decision**: treat this take-home as a harness-engineering exercise. Invest in guardrails
that make bad code and tech debt physically hard to introduce, instead of spending the time budget
on extra features. Five entities, four endpoints, two pages — small enough that every line can trace
back to a constraint or a contract.

| Decision | What I gave up | What I got |
|---|---|---|
| `EXCLUDE USING gist` for the overlap rule | Postgres lock-in; harder to unit-test in isolation | Invariant can't be bypassed — not even by raw SQL or a future agent's "quick fix" |
| Single mutation surface (`withTransaction` + services), enforced by a custom ESLint rule | More boilerplate per endpoint | No route handler can silently corrupt state; reviewers never argue about layering |
| Custom ESLint plugin (4 AST rules) | A few hours upfront + a 6-file grandfathered list | A class of bug (bad SQL, N+1, unbounded queries) stops reaching code review |
| Property-based + real-Postgres integration tests | Slower than mocked unit tests | Concurrent-write corruption gets caught locally, not in production |
| Small feature surface | Less to demo | Every layer of the harness has a clear, named bug class it prevents |

The thesis: in an AI-assisted codebase, the bottleneck isn't writing features — it's keeping the
features correct as more code gets generated. The harness is what makes that scale.

---

## Architecture in 3 paragraphs

**Data model**: Five entities — Manager, Technician, Quote, Job, Notification. A Job belongs to
exactly one of each. The headline invariant — *no overlapping jobs per technician* — is enforced by a
Postgres `EXCLUDE USING gist` constraint, not by application code.
([docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) · [docs/generated/db-schema.md](./docs/generated/db-schema.md))

**Mutation flow**: API handler → `withTransaction(tx => svc.x(tx, ...))` → service writes job +
notification atomically → DB constraints validate or reject. A separate worker process polls the
notification outbox and "delivers" by logging. The web tier and worker tier have independent
lifecycles.

**Frontend**: Next.js 15 App Router. RSC fetches data via service layer; client components handle
form state and conflict UX. Visual tokens lifted verbatim from the hi-fi prototype in
`docs/design-docs/frontend/`.

---

## Run it locally

```bash
docker compose up -d db
pnpm install && pnpm prisma migrate deploy && pnpm prisma db seed
pnpm dev
```

Then open `http://localhost:3000`. Use the role-picker dropdown in the top bar to switch between
manager (`/dispatch`) and technician (`/schedule`) views.

Full setup notes and cloud topology: [infra/README.md](./infra/README.md).

---

## Verify the harness

| To confirm | Run |
|---|---|
| EXCLUDE constraint enforced | `pnpm vitest run conflict.property` (30 random scenarios, zero overlaps post-state) |
| Service is sole mutation surface | `pnpm vitest run boundary-grep` |
| Schema/migrations consistent | `pnpm prisma migrate diff --exit-code` |
| ESLint plugin catches its targets | `pnpm vitest run eslint-plugin-sched` |
| Type harness | `pnpm tsc --noEmit` |
| Full chain | `make harness` |

---

## With more time, I'd add

In rough priority order:

1. **Real auth** — current cookie-stub is in [`src/lib/auth.ts`](./src/lib/auth.ts). OAuth via
   NextAuth or Clerk; `principal` parent table to unify Manager/Technician identity (see
   [HARNESS.md](./docs/HARNESS.md) → polymorphic actor identity).

2. **Prisma v7 adapter error mapping** — `@prisma/adapter-pg` throws `DriverAdapterError` on
   constraint violations, not `PrismaClientKnownRequestError`. The service layer catches the wrong
   type; the API route handler has a fallback that masks it. The correct fix is to inspect error
   cause in the service and re-throw a typed conflict error.

3. **ESLint grandfathered-list cleanup** — 6 source files in `eslint.config.ts` are exempt from
   custom rules (pre-existing violations when the plugin was introduced). Remediate each file and
   remove the exemption entries.

4. **More carsage ESLint rules** — `no-offset-pagination-large-tables`, `require-revision-in-update`,
   `no-unbounded-deleteMany`. Each closes a specific footgun class not yet covered.

5. **Real AWS Terraform** — the stub in [`infra/terraform/main.tf`](./infra/terraform/main.tf)
   describes the target topology; converting to a runnable stack with OIDC deploy is a 1-day
   exercise.

---

## AI workflow notes

This codebase was built with Claude Code (Anthropic's coding agent CLI) orchestrated via the `gsd`
harness skill. The six harness layers aren't decorative — they're what made AI-assisted development
safe to use in production-shaped code:

- **Schema constraints** caught two attempts to "just check overlap in the service layer" before they
  shipped
- **Boundary-grep test** caught one attempt to write a Prisma update directly in a route handler
- **ESLint plugin** caught two `findMany()` calls without `take`

The pattern — "build harness first, let AI fill in implementations within the constraints" — is
borrowed from my production project **carsage** (private repo, internal tool), which ships an
11-rule `eslint-plugin-carsage` and has used this pattern across dozens of agentic contributions.
The 4 rules in this take-home are a focused subset, rewritten from scratch for clarity.

The harness IS the value proposition here, not a side note.

---

## Companion docs

| Doc | Purpose |
|---|---|
| [docs/HARNESS.md](./docs/HARNESS.md) | Six-layer harness — full rationale and trade-off ledger |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System design, data model, request flows |
| [docs/DIAGRAMS.md](./docs/DIAGRAMS.md) | Four GitHub-rendered Mermaid diagrams (architecture · ERD · scheduling · outbox) |
| [infra/README.md](./infra/README.md) | IaC philosophy, docker compose, AWS topology stub |
| [docs/generated/db-schema.md](./docs/generated/db-schema.md) | DDL reference (generated) |
| [docs/prd-specs/prd.md](./docs/prd-specs/prd.md) | Formal requirements |
| [docs/prd-specs/rtm.md](./docs/prd-specs/rtm.md) | Requirements traceability matrix |
| [docs/PLANS.md](./docs/PLANS.md) | Implementation plan |
