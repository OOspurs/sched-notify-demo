import type { Job } from '@/generated/prisma/client';
import type { Tx } from '@/lib/db/transaction';
import type { JobId } from '@/lib/db/ids';
import { ConflictError } from '@/lib/errors';
import { writeNotification } from '@/lib/notifications/outbox';
import { prisma } from '@/lib/db/client';

export async function completeJob(
  tx: Tx,
  id: JobId,
  actor: { kind: 'technician' | 'manager'; id: string },
): Promise<Job> {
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

/**
 * Read-only: list all non-cancelled jobs whose start_at falls on the given UTC date.
 * Thin wrapper around listJobsInRange for the single-day case (dispatch panel).
 */
export async function listJobsByDate(date: string) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return listJobsInRange(date, next.toISOString().slice(0, 10));
}

/**
 * Read-only: list non-cancelled jobs whose start_at falls in the half-open
 * [from, to) UTC date range. Both args are YYYY-MM-DD. Used by the manage
 * calendar (month grid) and the dispatch day panel.
 */
export async function listJobsInRange(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  return prisma.job.findMany({
    take: 1000,
    where: {
      status: { not: 'cancelled' },
      deletedAt: null,
      startAt: { gte: start, lt: end },
    },
    include: {
      quote: { select: { id: true, title: true, customerName: true } },
      technician: { select: { id: true, name: true } },
      manager: { select: { id: true, name: true } },
    },
    orderBy: [{ startAt: 'asc' }, { technicianId: 'asc' }],
  });
}
