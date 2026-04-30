import { test, expect, beforeEach, afterAll } from 'vitest';
import type { Manager, Technician } from '@/generated/prisma/client';
import { prisma } from '@/lib/db/client';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';
import { asQuoteId, asManagerId, asTechnicianId } from '@/lib/db/ids';
import { resetDb } from './setup';

let manager: Manager;
let technician: Technician;

const START_AT = new Date('2026-07-01T08:00:00Z');

beforeEach(async () => {
  await resetDb();
  manager = await prisma.manager.create({ data: { name: 'NtfMgr', email: 'ntf-mgr@test.ts' } });
  technician = await prisma.technician.create({ data: { name: 'NtfTech', email: 'ntf-tech@test.ts' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

test('assignment writes notification inside same tx as job', async () => {
  const quote = await prisma.quote.create({ data: { title: 'NtfQ' } });

  const job = await withTransaction((tx) =>
    assignQuote(tx, {
      quoteId: asQuoteId(quote.id),
      technicianId: asTechnicianId(technician.id),
      managerId: asManagerId(manager.id),
      startAt: START_AT,
    })
  );

  const [jobs, notifs] = await Promise.all([
    prisma.job.findMany({ where: { id: job.id } }),
    prisma.notification.findMany({ where: { jobId: job.id } }),
  ]);

  expect(jobs).toHaveLength(1);
  expect(notifs).toHaveLength(1);
  expect(notifs[0]!.kind).toBe('job_assigned');
  expect(notifs[0]!.recipientId).toBe(technician.id);
});

test('tx rollback discards both job and notification', async () => {
  const quote = await prisma.quote.create({ data: { title: 'RollbackQ' } });

  await expect(
    prisma.$transaction(async (tx) => {
      await assignQuote(tx, {
        quoteId: asQuoteId(quote.id),
        technicianId: asTechnicianId(technician.id),
        managerId: asManagerId(manager.id),
        startAt: START_AT,
      });
      throw new Error('deliberate_rollback');
    })
  ).rejects.toThrow('deliberate_rollback');

  const [jobs, notifs] = await Promise.all([
    prisma.job.findMany(),
    prisma.notification.findMany(),
  ]);

  expect(jobs).toHaveLength(0);
  expect(notifs).toHaveLength(0);
});
