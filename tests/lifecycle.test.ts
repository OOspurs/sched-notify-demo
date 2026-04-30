import { test, expect, beforeEach, afterAll } from 'vitest';
import type { Manager, Technician } from '@/generated/prisma/client';
import { prisma } from '@/lib/db/client';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote, cancelJob } from '@/lib/services/assignment';
import { completeJob } from '@/lib/services/jobs';
import { asQuoteId, asManagerId, asTechnicianId, asJobId } from '@/lib/db/ids';
import { ConflictError } from '@/lib/errors';
import { resetDb } from './setup';

let manager: Manager;
let technician: Technician;

const START_AT = new Date('2026-06-15T09:00:00Z');

beforeEach(async () => {
  await resetDb();
  manager = await prisma.manager.create({ data: { name: 'LCMgr', email: 'lc-mgr@test.ts' } });
  technician = await prisma.technician.create({ data: { name: 'LCTech', email: 'lc-tech@test.ts' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createScheduledJob() {
  const quote = await prisma.quote.create({ data: { title: 'LC Quote' } });
  const job = await withTransaction((tx) =>
    assignQuote(tx, {
      quoteId: asQuoteId(quote.id),
      technicianId: asTechnicianId(technician.id),
      managerId: asManagerId(manager.id),
      startAt: START_AT,
    })
  );
  return job;
}

test('scheduled -> completed (allowed)', async () => {
  const job = await createScheduledJob();
  const result = await withTransaction((tx) =>
    completeJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );
  expect(result.status).toBe('completed');
});

test('scheduled -> cancelled (allowed)', async () => {
  const job = await createScheduledJob();
  const result = await withTransaction((tx) =>
    cancelJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );
  expect(result.status).toBe('cancelled');
});

test('completed -> completed (rejected with illegal_transition)', async () => {
  const job = await createScheduledJob();
  await withTransaction((tx) =>
    completeJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );

  await expect(
    withTransaction((tx) =>
      completeJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
    )
  ).rejects.toSatisfy((err: unknown) => {
    return err instanceof ConflictError && err.code === 'illegal_transition';
  });
});

test('cancelled -> completed (rejected with illegal_transition)', async () => {
  const job = await createScheduledJob();
  await withTransaction((tx) =>
    cancelJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );

  await expect(
    withTransaction((tx) =>
      completeJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
    )
  ).rejects.toSatisfy((err: unknown) => {
    return err instanceof ConflictError && err.code === 'illegal_transition';
  });
});
