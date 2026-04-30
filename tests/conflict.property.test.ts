import { test, beforeAll, afterAll } from 'vitest';
import fc from 'fast-check';
import { prisma } from '@/lib/db/client';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';
import { asQuoteId, asManagerId, asTechnicianId } from '@/lib/db/ids';
import type { Manager, Technician, Quote } from '@/generated/prisma/client';
import { resetDb } from './setup';

let manager: Manager;
let technician: Technician;

beforeAll(async () => {
  await resetDb();
  manager = await prisma.manager.create({ data: { name: 'PropMgr', email: 'prop-mgr@test.ts' } });
  technician = await prisma.technician.create({ data: { name: 'PropTech', email: 'prop-tech@test.ts' } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seedQuotes(n: number): Promise<Quote[]> {
  return Promise.all(
    Array.from({ length: n }, (_, i) =>
      prisma.quote.create({ data: { title: `PropQ${i}` } })
    )
  );
}

test('no two non-cancelled jobs ever overlap for the same technician', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({ startHour: fc.integer({ min: 8, max: 16 }) }),
        { minLength: 5, maxLength: 30 }
      ),
      async (proposed) => {
        // Reset data but keep the shared manager/technician for this run
        await prisma.notification.deleteMany();
        await prisma.job.deleteMany();
        await prisma.quote.deleteMany();

        const quotes = await seedQuotes(proposed.length);

        await Promise.allSettled(
          proposed.map((p, i) =>
            withTransaction((tx) =>
              assignQuote(tx, {
                quoteId: asQuoteId(quotes[i]!.id),
                technicianId: asTechnicianId(technician.id),
                managerId: asManagerId(manager.id),
                startAt: new Date(
                  `2026-04-29T${String(p.startHour).padStart(2, '0')}:00:00Z`
                ),
              })
            ).catch(() => null)
          )
        );

        const overlaps = await prisma.$queryRaw<{ count: bigint }[]>`
          SELECT COUNT(*) AS count
          FROM job j1
          JOIN job j2
            ON j1.id < j2.id
           AND j1.technician_id = j2.technician_id
           AND tstzrange(j1.start_at, j1.end_at, '[)') && tstzrange(j2.start_at, j2.end_at, '[)')
          WHERE j1.status <> 'cancelled'
            AND j2.status <> 'cancelled'
        `;

        return Number(overlaps[0]?.count ?? 0) === 0;
      }
    ),
    { numRuns: 30 }
  );
});
