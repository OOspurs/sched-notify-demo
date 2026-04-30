# 01 — Bootstrap

> **Goal**: skeleton up — Next.js 15 + Prisma + Postgres 16 + TypeScript strict + tooling.
> **Time**: 0.25h
> **Depends on**: nothing
> **Unblocks**: 02 (schema), 07 (ESLint plugin)

## Files to create

| Path | Purpose |
|---|---|
| `package.json` | deps |
| `tsconfig.json` | strict TS |
| `next.config.ts` | Next.js config |
| `vitest.config.ts` | test runner |
| `eslint.config.ts` | flat config; placeholder for `eslint-plugin-sched` (wired in 07) |
| `docker-compose.yml` | postgres + web + worker services |
| `.env.example` | DATABASE_URL etc |
| `.env.local` | gitignored, copy from .example |
| `.gitignore` | node_modules, .next, .env.local, prisma/migrations/dev.db |
| `Makefile` | `make dev`, `make harness`, `make db-reset` |
| `README.md` | stub (filled in 09) |

## Install

```bash
pnpm dlx create-next-app@latest sched-notify --ts --tailwind --app --src-dir --import-alias "@/*"
cd sched-notify

# Runtime
pnpm add @prisma/client zod
pnpm add -D prisma @types/node

# Test
pnpm add -D vitest @vitest/coverage-v8 fast-check
pnpm add -D testcontainers @testcontainers/postgresql

# Tooling
pnpm add -D @typescript-eslint/parser @typescript-eslint/utils
pnpm add -D concurrently tsx

pnpm prisma init --datasource-provider postgresql
```

## tsconfig.json — strict knobs

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "moduleResolution": "Bundler",
    "verbatimModuleSyntax": true
  }
}
```

These are non-negotiable — Layer 3 (type harness) requires them.

## docker-compose.yml — three services

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: schednotify
      POSTGRES_PASSWORD: schednotify_dev
      POSTGRES_DB: sched_notify
    ports: ['5432:5432']
    volumes: ['db-data:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U schednotify']
      interval: 2s
      timeout: 3s
      retries: 10

  web:
    build: .
    command: pnpm dev
    depends_on:
      db: { condition: service_healthy }
    environment:
      DATABASE_URL: postgresql://schednotify:schednotify_dev@db:5432/sched_notify
    ports: ['3000:3000']
    volumes: ['.:/app', '/app/node_modules']

  worker:
    build: .
    command: pnpm tsx src/workers/outbox.ts
    depends_on:
      db: { condition: service_healthy }
    environment:
      DATABASE_URL: postgresql://schednotify:schednotify_dev@db:5432/sched_notify
    volumes: ['.:/app', '/app/node_modules']

volumes:
  db-data:
```

## Makefile

```make
.PHONY: dev db-reset harness test test-prop ci-local

dev:
	docker compose up -d db
	@until docker compose exec db pg_isready -U schednotify > /dev/null 2>&1; do sleep 1; done
	pnpm prisma migrate deploy
	pnpm tsx prisma/seed.ts
	pnpm concurrently "pnpm dev" "pnpm tsx src/workers/outbox.ts"

db-reset:
	docker compose down -v
	docker compose up -d db
	@until docker compose exec db pg_isready -U schednotify > /dev/null 2>&1; do sleep 1; done
	pnpm prisma migrate reset --force
	pnpm tsx prisma/seed.ts

harness:
	pnpm tsx scripts/harness.ts

test:
	pnpm vitest run

test-prop:
	pnpm vitest run conflict.property
```

## Validation

- [ ] `pnpm install` succeeds, no peer-dep warnings
- [ ] `pnpm dev` starts Next.js on `:3000` showing default landing
- [ ] `docker compose up -d db && docker compose exec db pg_isready` returns 0
- [ ] `pnpm tsc --noEmit` passes (no type errors on the bare skeleton)

## Commit

```
chore: bootstrap Next.js + Prisma + Postgres + tooling

Foundation phase. tsconfig strict knobs (noUncheckedIndexedAccess,
exactOptionalPropertyTypes) wired up to enable HARNESS Layer 3.
docker-compose declares web + worker as separate services per
ARCHITECTURE.md decoupled-tier requirement.
```

## Risks

- **Windows + docker-compose volumes**: `node_modules` mount can race with `pnpm install` inside the container. Mitigation: install locally first, then mount.
- **Prisma init creates a top-level `prisma/` dir**: ensure not nested inside `src/`.
