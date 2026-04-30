# 06 — Tests

> **Goal**: HARNESS Layer 4 — property-based concurrency + lifecycle + boundary-grep + outbox tests.
> **Time**: 1.0h
> **Depends on**: 02, 03, 04
> **Unblocks**: 08 (CI runs these)

## Files to create

| Path | Purpose |
|---|---|
| `tests/setup.ts` | testcontainers/postgres bootstrap, runs migrations + seeds |
| `tests/conflict.property.test.ts` | ⭐ fast-check, 50 random concurrent assigns |
| `tests/conflict.example.test.ts` | focused two-request race for narrative |
| `tests/lifecycle.test.ts` | scheduled→completed, scheduled→cancelled, illegal transitions |
| `tests/notifications.test.ts` | outbox writes inside tx; rollback discards both |
| `tests/quote-status-sync.test.ts` | service-layer sync: assign→scheduled, complete→completed |
| `tests/boundary-grep.test.ts` | fails CI if `prisma.{x}.(create\|update\|delete)` outside `src/lib/services/` |

## `tests/setup.ts` — testcontainers

```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

let container: StartedPostgreSqlContainer;
let prisma: PrismaClient;

export async function setupDb() {
  container = await new PostgreSqlContainer('postgres:16').withDatabase('test').withUsername('test').withPassword('test').start();
  process.env.DATABASE_URL = container.getConnectionUri();
  execSync('pnpm prisma migrate deploy', { env: process.env, stdio: 'inherit' });
  prisma = new PrismaClient();
  return prisma;
}

export async function teardownDb() {
  await prisma?.$disconnect();
  await container?.stop();
}

export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE notification, job, quote, technician, manager RESTART IDENTITY CASCADE');
}
```

`vitest.config.ts` → `globalSetup: 'tests/setup.ts'` + `testTimeout: 60_000` (testcontainers cold start).

## `conflict.property.test.ts` ⭐

```ts
import { test, expect } from 'vitest';
import fc from 'fast-check';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';

const slotArbitrary = fc.record({
  startHour: fc.integer({ min: 8, max: 16 }), // 2h jobs from 8:00 to 18:00
});

test.prop([fc.array(slotArbitrary, { minLength: 5, maxLength: 30 })])(
  'no two non-cancelled jobs ever overlap for the same technician',
  async (proposed) => {
    await resetDb();
    const { tech, manager, quotes } = await seedFixture(proposed.length);

    await Promise.allSettled(
      proposed.map((p, i) =>
        withTransaction((tx) =>
          assignQuote(tx, {
            quoteId: quotes[i].id,
            technicianId: tech.id,
            managerId: manager.id,
            startAt: new Date(`2026-04-29T${String(p.startHour).padStart(2,'0')}:00:00Z`),
          })
        ).catch(() => null) // some will conflict; that's the point
      )
    );

    const overlaps = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) as count FROM job j1 JOIN job j2
        ON j1.id < j2.id AND j1.technician_id = j2.technician_id
       AND tstzrange(j1.start_at, j1.end_at, '[)') && tstzrange(j2.start_at, j2.end_at, '[)')
      WHERE j1.status <> 'cancelled' AND j2.status <> 'cancelled'`;

    expect(Number(overlaps[0].count)).toBe(0);
  },
  { numRuns: 30 }
);
```

This single test is the most important in the suite. It proves the EXCLUDE constraint holds under arbitrary concurrent load.

## `boundary-grep.test.ts`

```ts
import { test, expect } from 'vitest';
import { execSync } from 'node:child_process';

test('Prisma mutations only happen inside lib/services/', () => {
  const result = execSync(
    `git grep -nE "prisma\\.[a-zA-Z]+\\.(create|update|delete|upsert|deleteMany|updateMany|createMany)" -- "src/" ":!src/lib/services/" || true`,
    { encoding: 'utf8' }
  );
  if (result.trim()) {
    throw new Error(`Boundary violated — Prisma mutations found outside lib/services/:\n${result}`);
  }
});
```

This test enforces HARNESS Layer 2 mechanically. Add to CI gates.

## `lifecycle.test.ts`

```ts
test('scheduled -> completed allowed', async () => { ... expect(updated.status).toBe('completed'); });
test('scheduled -> cancelled allowed', ...);
test('completed -> scheduled rejected', async () => { await expect(...).rejects.toThrow('illegal_transition'); });
test('cancelled -> completed rejected', ...);
```

## `quote-status-sync.test.ts`

```ts
test('assigning a quote flips quote.status open -> scheduled', async () => {
  const quote = await fixtures.createOpenQuote();
  await withTransaction((tx) => assignQuote(tx, { quoteId: quote.id, ... }));
  const after = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
  expect(after.status).toBe('scheduled');
});

test('completing job flips quote.status scheduled -> completed', ...);

test('cancelling the only scheduled job flips quote.status -> open', ...);
```

## `notifications.test.ts`

```ts
test('assignment writes a notification inside same tx', ...);
test('tx rollback discards both job and notification', async () => {
  // inject failure mid-tx, assert no rows
});
```

## Validation

- [ ] `pnpm vitest run` → all green
- [ ] Property test runs ≥30 random scenarios, each with 5-30 concurrent assigns, total < 30s
- [ ] Boundary grep finds zero violations against final codebase
- [ ] Lifecycle test asserts both happy and illegal transitions

## Commit

```
test: HARNESS Layer 4 — concurrency + lifecycle + boundary

Property-based test (fast-check) generates 30 random concurrent assignment
scenarios; the post-state is asserted to contain zero overlapping ranges.
This is the structural guarantee that the EXCLUDE constraint holds, not
just that it works for cases I happened to think of.

Boundary-grep test fails CI if any Prisma mutation appears outside
lib/services/ — mechanically enforces HARNESS Layer 2's single mutation
surface.
```

## Risks

- **testcontainers cold start on Windows**: 30-60s first run, image pull etc. Mitigation: pre-pull image (`docker pull postgres:16`) once.
- **fast-check shrinking**: failures may take time to minimize; use `numRuns: 30` not 100 for take-home budget.
- **Race in setup**: ensure `resetDb()` runs serially (not in `beforeEach` of parallelized suites).
