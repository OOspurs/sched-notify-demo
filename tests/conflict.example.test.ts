import { test, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@/lib/db/client';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';
import { asQuoteId, asManagerId, asTechnicianId } from '@/lib/db/ids';
import { resetDb } from './setup';

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

test('concurrent assign of same slot → exactly one succeeds, DB has one job', async () => {
  const manager = await prisma.manager.create({ data: { name: 'ExMgr', email: 'ex-mgr@test.ts' } });
  const tech = await prisma.technician.create({ data: { name: 'ExTech', email: 'ex-tech@test.ts' } });
  const [q1, q2] = await Promise.all([
    prisma.quote.create({ data: { title: 'ExQ1' } }),
    prisma.quote.create({ data: { title: 'ExQ2' } }),
  ]);

  const startAt = new Date('2026-06-01T10:00:00Z');
  const input = (quoteId: string) => ({
    quoteId: asQuoteId(quoteId),
    technicianId: asTechnicianId(tech.id),
    managerId: asManagerId(manager.id),
    startAt,
  });

  const results = await Promise.allSettled([
    withTransaction((tx) => assignQuote(tx, input(q1!.id))),
    withTransaction((tx) => assignQuote(tx, input(q2!.id))),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');

  // Structural invariant: exactly one request wins, one loses
  expect(fulfilled).toHaveLength(1);
  expect(rejected).toHaveLength(1);

  // DB invariant: exactly one non-cancelled job committed for this slot
  const jobs = await prisma.job.findMany({
    where: { technicianId: tech.id, status: { not: 'cancelled' } },
  });
  expect(jobs).toHaveLength(1);
  expect(jobs[0]!.status).toBe('scheduled');
});
