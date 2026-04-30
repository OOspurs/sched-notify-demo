# 03 — Service Layer

> **Goal**: `withTransaction` + service functions + outbox + branded IDs. The single mutation surface that Layer 2 promises.
> **Time**: 0.75h
> **Depends on**: 02 (schema)
> **Unblocks**: 04 (API), 06 (tests)

## Files to create

| Path | Purpose |
|---|---|
| `src/lib/db/client.ts` | Prisma singleton (Next.js HMR-safe) |
| `src/lib/db/transaction.ts` | `withTransaction(fn)` |
| `src/lib/db/ids.ts` | branded ID types (`ManagerId`, `TechnicianId`, ...) |
| `src/lib/services/assignment.ts` | `assignQuote`, `cancelJob` |
| `src/lib/services/jobs.ts` | `completeJob` |
| `src/lib/services/quotes.ts` | `listOpenQuotes`, `getQuote` |
| `src/lib/notifications/outbox.ts` | `writeNotification(tx, ...)` |
| `src/lib/errors.ts` | `ConflictError`, `NotFoundError`, error mapping |

## Patterns

### `transaction.ts`

```ts
import { Prisma } from '@prisma/client';
import { prisma } from './client';

export type Tx = Prisma.TransactionClient;

export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return await prisma.$transaction(fn, {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: 5_000,
    timeout: 10_000,
  });
}
```

### Branded IDs (`ids.ts`)

```ts
declare const __brand: unique symbol;
type Brand<K, T> = K & { readonly [__brand]: T };

export type ManagerId    = Brand<string, 'ManagerId'>;
export type TechnicianId = Brand<string, 'TechnicianId'>;
export type QuoteId      = Brand<string, 'QuoteId'>;
export type JobId        = Brand<string, 'JobId'>;

export const asManagerId    = (s: string) => s as ManagerId;
export const asTechnicianId = (s: string) => s as TechnicianId;
export const asQuoteId      = (s: string) => s as QuoteId;
export const asJobId        = (s: string) => s as JobId;
```

### Service signature contract

**Hard rule**: every service function takes `(tx: Tx, ...args)` first param. Never opens its own tx.

```ts
// services/assignment.ts
export async function assignQuote(
  tx: Tx,
  input: { quoteId: QuoteId; technicianId: TechnicianId; managerId: ManagerId; startAt: Date }
): Promise<Job> {
  const endAt = new Date(input.startAt.getTime() + 2 * 60 * 60 * 1000);

  let job: Job;
  try {
    job = await tx.job.create({
      data: { quoteId: input.quoteId, technicianId: input.technicianId, managerId: input.managerId,
              startAt: input.startAt, endAt, status: 'scheduled' },
    });
  } catch (e) {
    // SQLSTATE 23P01 = exclusion_violation
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.meta?.code === '23P01' || e.message.includes('23P01'))) {
      throw new ConflictError('slot_taken', { technicianId: input.technicianId, window: { startAt: input.startAt, endAt } });
    }
    throw e;
  }

  // Sync quote.status (decision: service-layer sync, no trigger — see HARNESS.md Layer 1)
  await tx.quote.update({ where: { id: input.quoteId }, data: { status: 'scheduled' } });

  // Outbox notification — same tx
  await writeNotification(tx, {
    kind: 'job_assigned',
    recipientType: 'technician',
    recipientId: input.technicianId,
    jobId: job.id as JobId,
    payload: { jobId: job.id, quoteId: input.quoteId, startAt: input.startAt, endAt },
  });

  return job;
}
```

### `completeJob`

```ts
export async function completeJob(tx: Tx, id: JobId, actor: { kind: 'technician' | 'manager'; id: string }): Promise<Job> {
  const job = await tx.job.findUniqueOrThrow({ where: { id } });
  if (job.status !== 'scheduled') {
    throw new ConflictError('illegal_transition', { from: job.status, to: 'completed' });
  }

  const updated = await tx.job.update({
    where: { id },
    data: { status: 'completed', revision: { increment: 1 } },
  });

  await tx.quote.update({ where: { id: updated.quoteId }, data: { status: 'completed' } });

  await writeNotification(tx, {
    kind: 'job_completed',
    recipientType: 'manager',
    recipientId: updated.managerId,
    jobId: id,
    payload: { jobId: id, completedBy: actor },
  });

  return updated;
}
```

### `outbox.ts`

```ts
export async function writeNotification(tx: Tx, n: {
  kind: 'job_assigned' | 'job_updated' | 'job_completed';
  recipientType: 'manager' | 'technician';
  recipientId: string;
  jobId: JobId;
  payload: unknown;
}) {
  await tx.notification.create({ data: { ...n, payload: n.payload as Prisma.InputJsonValue } });
}
```

This is the **only** function that writes to `notification`. The boundary-grep test (06) enforces this.

## Validation

- [ ] `pnpm tsc --noEmit` passes
- [ ] Branded ID type test: `const m: ManagerId = "x" as TechnicianId` should be a TS error
- [ ] Manual smoke (tsx script):
  ```ts
  import { withTransaction } from './src/lib/db/transaction';
  import { assignQuote } from './src/lib/services/assignment';
  // call twice with same window — second throws ConflictError
  ```

## Commit

```
feat(svc): service layer + outbox + branded IDs

services/ is the single mutation surface (HARNESS Layer 2). Every service
takes `tx` and never opens its own transaction; API handlers wrap in
withTransaction. Outbox notifications are written inside the same tx as
the triggering job mutation — atomic, no orphans.

quote.status sync is service-layer (not a DB trigger) — see HARNESS.md
"What lives in DB vs application" for the rationale.
```

## Risks

- **Prisma error shape**: `e.meta.code` vs `e.code` differ across Prisma versions. Test against actual thrown error.
- **`isolationLevel: RepeatableRead`**: needed for read-after-write consistency in lifecycle tests; avoid Serializable (retry hell).
- **Forgetting `await` on outbox.write**: silently drops notifications. Lint rule planned in 07 (`@typescript-eslint/no-floating-promises`).
