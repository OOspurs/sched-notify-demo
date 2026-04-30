# 09 — README + final pass

> **Goal**: trade-off-led narrative README that opens with the OpenAI harness-engineering thesis and routes to deep docs. Final cross-link sweep.
> **Time**: 0.5h
> **Depends on**: everything else done
> **Unblocks**: submission

## File to create

| Path | Purpose |
|---|---|
| `README.md` | landing doc for the GitHub repo |

Plus a final sweep of:
- `ARCHITECTURE.md`, `HARNESS.md`, `infra/README.md`, `docs/generated/db-schema.md` cross-links
- TODOs scattered through code (`grep -nE 'TODO|FIXME' src/`)

## README narrative order (locked in earlier discussion)

1. **Trade-offs lede** — opens with the OpenAI thesis, frames the codebase as a deliberate harness response to AI-generated code
2. **The 6-layer harness in 90 seconds** — table summary linking to HARNESS.md
3. **Architecture in 3 paragraphs** — link to ARCHITECTURE.md
4. **Run it locally** — 3 commands
5. **Verify it** — how to confirm each harness layer is real
6. **What I'd add with more time** — focused, 4-5 bullets
7. **AI workflow notes** — built with Claude Code; carsage attribution

## Section 1 — opening prose (the lede)

```markdown
# sched-notify

> A service scheduling & notification system built as a full-stack take-home demo.
> Built with Claude Code under harness discipline.

OpenAI's [*Harness Engineering*](https://openai.com/index/harness-engineering/) essay argues that as more code becomes AI-generated, the bottleneck shifts from writing code to **constraining it**. The interesting work moves from "what should this function do" to "what guardrails make it impossible for this function to introduce technical debt."

This codebase is built on that thesis.

The spec is small (5 entities, 4 endpoints, 2 pages). The interesting work isn't the features — it's the six harness layers that ensure those features stay correct as the team grows and as more code gets written by AI. Every layer below addresses a *named* class of bug; every trade-off is documented; every layer's cost is explicit.
```

## Section 2 — harness table

```markdown
## The harness in 90 seconds

| Layer | Mechanism | Bug class it prevents |
|---|---|---|
| 1. DB invariants | `EXCLUDE` GiST · `CHECK` · FK · partial unique | bypassed business rules |
| 2. Transaction discipline | `withTransaction` + service single mutation surface | read-after-write inconsistency |
| 3. Type harness | Zod boundaries · branded IDs · strict TS | wrong-ID-to-wrong-slot |
| 4. Concurrency tests | property-based + integration (real Postgres) | concurrent corruption |
| 5. Custom ESLint plugin ⭐ | 4 AST-level rules | bad SQL · N+1 · perf debt |
| 6. CI gate | typecheck + lint + tests + migration drift | any of the above slipping through |

Full design rationale and trade-off ledger: [HARNESS.md](./HARNESS.md).
```

## Section 3 — architecture (3 paragraphs)

Brief — link out to ARCHITECTURE.md:

```markdown
## Architecture in 3 paragraphs

**Data model**: Five entities — Manager, Technician, Quote, Job, Notification. A Job belongs to exactly one of each. The headline invariant — *no overlapping jobs per technician* — is enforced by a Postgres `EXCLUDE USING gist` constraint, not by application code. ([db-schema.md](./docs/generated/db-schema.md))

**Mutation flow**: API handler → `withTransaction(tx => svc.x(tx, ...))` → service writes job + notification atomically → DB constraints validate or reject. A separate worker process polls the notification outbox and "delivers" by logging. The web tier and worker tier have independent lifecycles. ([ARCHITECTURE.md](./ARCHITECTURE.md))

**Frontend**: Next.js 15 App Router. RSC fetches data via service layer; client components handle form state and conflict UX. Visual tokens lifted verbatim from the hi-fi prototype in `docs/design-docs/frontend/`.
```

## Section 4 — run it

```markdown
## Run it locally

```bash
docker compose up -d db
pnpm install
pnpm prisma migrate deploy && pnpm prisma db seed
pnpm dev
```

Then open `http://localhost:3000`. Use the role-picker dropdown in the top bar to switch between manager (`/dispatch`) and technician (`/schedule`) views.

curl examples and full setup notes: see `infra/README.md`.
```

## Section 5 — verify the harness

```markdown
## Verify the harness

| To confirm | Run |
|---|---|
| EXCLUDE constraint enforced | `pnpm vitest run conflict.property` (30 random scenarios, zero overlaps in post-state) |
| Service is single mutation surface | `pnpm vitest run boundary-grep` (greps `prisma.{x}.(create\|update\|delete)` outside `lib/services/`) |
| Schema/migrations consistent | `pnpm prisma migrate diff --exit-code` |
| ESLint plugin catches its targets | `pnpm vitest run eslint-plugin-sched` |
| Type harness | `pnpm tsc --noEmit` |
| Full chain | `make harness` |
```

## Section 6 — with more time

```markdown
## With more time, I'd add

In rough priority order:

1. **Real auth** — current cookie-stub is documented in [auth.ts](src/lib/auth.ts). OAuth via NextAuth or Clerk; `principal` parent table to unify Manager/Technician identity (see HARNESS.md → polymorphic actor identity).
2. **WebSocket/SSE for live updates** — manager sees the conflict timeline update in real time as other managers schedule.
3. **Calendar UI for technicians** — list view ships; calendar is in scope-deferred bucket.
4. **More ESLint rules from carsage's 11** — `no-offset-pagination-large-tables`, `require-revision-in-update`, `no-unbounded-deleteMany`. Each closes a specific footgun class.
5. **Real AWS Terraform** — the stub in `infra/terraform/main.tf` describes target topology; converting to a runnable stack with OIDC deploy is a 1-day exercise (carsage uses this exact stack in production).
```

## Section 7 — AI workflow notes

```markdown
## AI workflow notes

This codebase was built with Claude Code (Anthropic's coding agent CLI). The harness layers above aren't decorative — they're what made AI-assisted development safe to use in production-shaped code:

- **Schema constraints** caught two attempts to "just check overlap in the service layer" before they shipped
- **Boundary-grep test** caught one attempt to write a Prisma update directly in a route handler
- **ESLint plugin** caught two `findMany()` calls without `take`

The pattern of "build harness first, let AI fill in implementations within the constraints" is borrowed from my production project [carsage](#) (private repo, internal tool), which ships an 11-rule `eslint-plugin-carsage` and has used this pattern across dozens of agentic contributions.
```

## Final sweep checklist

- [ ] Every doc cross-references its companions (ARCHITECTURE ↔ HARNESS ↔ db-schema ↔ infra/README ↔ README)
- [ ] No `TODO`/`FIXME` left in source: `grep -nE 'TODO|FIXME' src/` returns empty
- [ ] No commented-out code blocks
- [ ] No leftover console.log statements
- [ ] No `.env` or secrets accidentally committed: `git ls-files | grep -E '\.env(?!\.example)'` returns empty
- [ ] All commits follow conventional format (`type(scope): subject`)
- [ ] `pnpm install && pnpm prisma migrate deploy && pnpm dev` works on a fresh clone (test on a sibling worktree)
- [ ] Submission link works (GitHub repo public)

## Commit

```
docs: README — trade-off-led narrative + AI workflow notes

Lede opens with OpenAI harness-engineering thesis to frame the codebase
not as a feature implementation but as a deliberate harness response to
AI-generated code. Six-layer summary table links out to HARNESS.md for
depth. Architecture summarized in 3 paragraphs.

AI workflow notes section discloses use of Claude Code under harness
discipline; carsage attribution credits the production-tested pattern
this submission scales down from.
```

## Risks

- **README too long**: target 200 lines max. If it's longer, the lede gets buried. Move depth to companion docs.
- **AI disclosure tone**: "AI workflow notes" should read confident, not apologetic. The harness IS the value proposition here.
- **Forgotten TODO**: a single `// TODO: real auth` is fine if it's documented; an undocumented `// FIXME` looks careless.
