# 02 — DB Schema

> **Goal**: Prisma schema + 3 migrations + seed. The headline harness invariant (`EXCLUDE` GiST) lands here.
> **Time**: 0.75h
> **Depends on**: 01 (bootstrap)
> **Unblocks**: 03 (service), 06 (tests)
> **Reference**: [docs/generated/db-schema.md](../generated/db-schema.md) (DDL truth)

## Files to create

| Path | Source |
|---|---|
| `prisma/schema.prisma` | Prisma schema mirroring db-schema.md |
| `prisma/migrations/0001_extensions/migration.sql` | hand-written |
| `prisma/migrations/0002_init/migration.sql` | Prisma-generated |
| `prisma/migrations/0003_constraints/migration.sql` | hand-written |
| `prisma/migrations/migration_lock.toml` | `provider = "postgresql"` |
| `prisma/seed.ts` | seed data |

## prisma/schema.prisma

```prisma
generator client {
  provider = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [btree_gist]
}

model Manager {
  id        String   @id @default(uuid()) @db.Uuid
  name      String   @db.VarChar(255)
  email     String   @db.VarChar(255)
  features  Json?
  createdBy String?  @map("created_by") @db.Uuid
  updatedBy String?  @map("updated_by") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz
  deletedAt DateTime? @map("deleted_at") @db.Timestamptz
  jobs      Job[]
  @@map("manager")
}

// ... (Technician, Quote, Job, Notification — see db-schema.md for shapes)
```

Key Prisma quirks:
- `@updatedAt` makes Prisma maintain `updated_at` automatically (replacing the trigger we cut).
- All enum-like fields are `String` + handled by CHECK in 0003 (no Prisma `enum` — those generate Postgres ENUM types we don't want).
- Range `tstzrange` not modeled in Prisma; the EXCLUDE constraint lives in 0003.

## Migration 0001 — extensions

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
```

Generate:
```bash
mkdir -p prisma/migrations/0001_extensions
# write migration.sql by hand
```

## Migration 0002 — init (Prisma-generated)

```bash
pnpm prisma migrate dev --name init --create-only
# do NOT edit; this is Prisma's truth
```

## Migration 0003 — constraints (hand-written)

The headline file. Contains:
- 4 CHECK constraints on `job` (status, duration=2h, time_order)
- 1 EXCLUDE GiST on `job` (no overlap)
- 1 CHECK on `quote.status`
- 2 CHECKs on `notification` (kind, recipient_type)
- All partial indexes (uq_manager_email_active, uq_job_quote_active, idx_job_tech_window, etc.)

Copy-paste from [db-schema.md](../generated/db-schema.md). Keep ordering: ALTER TABLE first, then CREATE INDEX.

## prisma/seed.ts

```ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const sarah   = await prisma.manager.create({ data: { name: 'Sarah Chen',     email: 'sarah@example.test' } });
  const marcus  = await prisma.manager.create({ data: { name: 'Marcus Johnson', email: 'marcus@example.test' } });
  const priya   = await prisma.manager.create({ data: { name: 'Priya Patel',    email: 'priya@example.test' } });

  const alex    = await prisma.technician.create({ data: { name: 'Alex Rivera', email: 'alex@example.test' } });
  const jamie   = await prisma.technician.create({ data: { name: 'Jamie Kim',   email: 'jamie@example.test' } });
  const sam     = await prisma.technician.create({ data: { name: 'Sam Tanaka',  email: 'sam@example.test' } });

  await prisma.quote.createMany({ data: [
    { title: 'Kitchen renovation',     customerName: 'Hartman family',       description: 'Full kitchen remodel...' },
    { title: 'HVAC unit replacement',  customerName: 'Riverside Apartments', description: 'Replace 3rd-floor unit...' },
    { title: 'Bathroom retiling',      customerName: 'Chen residence',       description: 'Master bath retile, 80sqft' },
    { title: 'Garage door installation',customerName: 'Patel property',       description: 'New automated double-door' },
    { title: 'Deck refinishing',       customerName: 'Wilson home',          description: 'Sand and stain 200 sqft cedar' },
  ] });

  // Pre-existing job for Alex on 2026-04-29 14:00–16:00 (used to test conflict path)
  // Pick the HVAC quote for this so dispatch demo matches huashu prototype.
  const hvac = await prisma.quote.findFirstOrThrow({ where: { title: 'HVAC unit replacement' } });
  await prisma.job.create({ data: {
    quoteId: hvac.id, technicianId: alex.id, managerId: marcus.id,
    startAt: new Date('2026-04-29T14:00:00Z'),
    endAt:   new Date('2026-04-29T16:00:00Z'),
    status: 'scheduled',
  } });
}

main().finally(() => prisma.$disconnect());
```

`package.json` → `"prisma": { "seed": "tsx prisma/seed.ts" }`.

## Validation

- [ ] `pnpm prisma migrate deploy` runs all 3 migrations without error
- [ ] `pnpm prisma db seed` populates without conflict
- [ ] Manual psql: insert two overlapping jobs for Alex → second fails with SQLSTATE `23P01`:
  ```sql
  INSERT INTO job (...) VALUES (..., '2026-04-29 15:00', '2026-04-29 17:00', 'scheduled');
  -- ERROR: conflicting key value violates exclusion constraint "job_no_overlap"
  ```
- [ ] `\d+ job` shows EXCLUDE constraint listed

## Commit

```
feat(db): schema + EXCLUDE GiST constraint + seeds

EXCLUDE (technician_id WITH =, tstzrange(start_at, end_at) WITH &&) is the
headline invariant. Prevents concurrent overlap at the DB level — service
layer cannot be trusted to enforce this under race. Defends HARNESS Layer 1.

CHECK (end_at - start_at = interval '2 hours') is declarative;
trigger-based state machine deferred to future hardening (see HARNESS.md).
```

## Risks

- **Prisma `@@map` casing**: ensure model `Manager` maps to table `manager` (snake_case).
- **`@db.Timestamptz` typo**: it's `Timestamptz`, not `TimestampTz`.
- **EXCLUDE syntax**: `tstzrange(start_at, end_at, '[)')` — third arg is the `[)` literal.
