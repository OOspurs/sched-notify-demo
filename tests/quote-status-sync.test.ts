import { test, expect, beforeEach, afterAll } from 'vitest';
import type { Manager, Technician } from '@/generated/prisma/client';
import { prisma } from '@/lib/db/client';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote, cancelJob } from '@/lib/services/assignment';
import { completeJob } from '@/lib/services/jobs';
import { asQuoteId, asManagerId, asTechnicianId, asJobId } from '@/lib/db/ids';
import { resetDb } from './setup';

let manager: Manager;
let technician: Technician;

const START_AT = new Date('2026-08-01T10:00:00Z');

beforeEach(async () => {
  await resetDb();
  manager = await prisma.manager.create({ data: { name: 'SyncMgr', email: 'sync-mgr@test.ts' } });
  technician = await prisma.technician.create({ data: { name: 'SyncTech', email: 'sync-tech@test.ts' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

test('assignQuote flips quote.status open -> scheduled', async () => {
  const quote = await prisma.quote.create({ data: { title: 'SyncQ1', status: 'open' } });
  expect(quote.status).toBe('open');

  await withTransaction((tx) =>
    assignQuote(tx, {
      quoteId: asQuoteId(quote.id),
      technicianId: asTechnicianId(technician.id),
      managerId: asManagerId(manager.id),
      startAt: START_AT,
    })
  );

  const updated = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
  expect(updated.status).toBe('scheduled');
});

test('completeJob flips quote.status scheduled -> completed', async () => {
  const quote = await prisma.quote.create({ data: { title: 'SyncQ2' } });

  const job = await withTransaction((tx) =>
    assignQuote(tx, {
      quoteId: asQuoteId(quote.id),
      technicianId: asTechnicianId(technician.id),
      managerId: asManagerId(manager.id),
      startAt: START_AT,
    })
  );

  await withTransaction((tx) =>
    completeJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );

  const updated = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
  expect(updated.status).toBe('completed');
});

test('cancelJob reverts quote.status scheduled -> open', async () => {
  const quote = await prisma.quote.create({ data: { title: 'SyncQ3' } });

  const job = await withTransaction((tx) =>
    assignQuote(tx, {
      quoteId: asQuoteId(quote.id),
      technicianId: asTechnicianId(technician.id),
      managerId: asManagerId(manager.id),
      startAt: START_AT,
    })
  );

  await withTransaction((tx) =>
    cancelJob(tx, asJobId(job.id), { kind: 'manager', id: manager.id })
  );

  const updated = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
  expect(updated.status).toBe('open');
});
