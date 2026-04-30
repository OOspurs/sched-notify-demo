# 08 — CI Workflow

> **Goal**: HARNESS Layer 6 — single GitHub Actions workflow that runs typecheck + lint + tests + migration drift on every PR.
> **Time**: 0.25h
> **Depends on**: 02 (migrations), 06 (tests), 07 (eslint plugin)
> **Unblocks**: nothing (last harness layer)

## Files to create

| Path | Purpose |
|---|---|
| `.github/workflows/ci.yml` | the pipeline |

That's it. Single workflow file.

## Pipeline

```yaml
name: ci

on:
  pull_request:
  push:
    branches: [main]

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    runs-on: ubuntu-latest
    timeout-minutes: 15

    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: schednotify
          POSTGRES_PASSWORD: schednotify_dev
          POSTGRES_DB: sched_notify
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U schednotify"
          --health-interval 5s
          --health-timeout 3s
          --health-retries 10

    env:
      DATABASE_URL: postgresql://schednotify:schednotify_dev@localhost:5432/sched_notify

    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
        with:
          version: 9

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'pnpm'

      - run: pnpm install --frozen-lockfile

      - name: Apply migrations
        run: pnpm prisma migrate deploy

      - name: Schema drift check
        run: pnpm prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datasource prisma/schema.prisma --exit-code

      - name: Typecheck
        run: pnpm tsc --noEmit

      - name: Lint (incl. custom plugin)
        run: pnpm lint

      - name: Tests
        run: pnpm vitest run

      - name: Build
        run: pnpm build
        env:
          # Build needs env vars; provide minimal stubs
          NEXT_TELEMETRY_DISABLED: '1'
```

## Key decisions

- **Single job, sequential steps** — keeps the pipeline simple. Take-home doesn't need parallelism.
- **Postgres as service container** instead of testcontainers — testcontainers in CI is layered Docker-in-Docker; service containers are native to GitHub Actions and faster.
- **Tests run against the service Postgres**, not testcontainers — `tests/setup.ts` checks `process.env.CI` and uses the service URL when set, otherwise spins up a testcontainer locally.
- **No deploy job** — explicitly out of scope (see [infra/README.md](../../infra/README.md)). `infra/terraform/` stub describes the production target topology.

## tests/setup.ts adjustment for CI

```ts
export async function setupDb() {
  if (process.env.CI && process.env.DATABASE_URL) {
    // Use the service container Postgres
    execSync('pnpm prisma migrate deploy', { env: process.env, stdio: 'inherit' });
    prisma = new PrismaClient();
  } else {
    container = await new PostgreSqlContainer('postgres:16').start();
    process.env.DATABASE_URL = container.getConnectionUri();
    execSync('pnpm prisma migrate deploy', { env: process.env, stdio: 'inherit' });
    prisma = new PrismaClient();
  }
  return prisma;
}
```

## Validation

- [ ] Workflow file passes `actionlint` (if locally installed)
- [ ] Push a branch to GitHub, confirm green run end-to-end
- [ ] Deliberately introduce a Prisma `findMany()` without `take` somewhere → `pnpm lint` fails on PR → revert
- [ ] Deliberately introduce a job with overlapping window in a test → `vitest` fails → revert

## Commit

```
ci: GitHub Actions — typecheck + lint + tests + migration drift + build

HARNESS Layer 6 gate. Postgres service container instead of testcontainers
for fewer moving parts. Schema-drift check ensures prisma/schema.prisma
stays consistent with applied migrations.

No deploy job — production target topology lives in infra/terraform/ as
illustrative stub (see infra/README.md). CD is future hardening.
```

## Risks

- **`prisma migrate diff --exit-code`**: returns non-zero when drift exists; ensure flag works as intended (Prisma CLI version >= 5.0).
- **Service container DNS**: `localhost:5432` vs `postgres:5432` differs by runner; ubuntu-latest exposes services on `localhost`.
- **Build failure on missing env**: provide `NEXT_TELEMETRY_DISABLED=1` and any other env vars the build needs; do NOT bake real secrets into CI yaml.
