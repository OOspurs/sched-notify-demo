import { Prisma } from '@/generated/prisma/client';
import type { Job } from '@/generated/prisma/client';
import type { Tx } from '@/lib/db/transaction';
import type { ManagerId, TechnicianId, QuoteId, JobId } from '@/lib/db/ids';
import { ConflictError } from '@/lib/errors';
import { writeNotification } from '@/lib/notifications/outbox';

interface AssignInput {
  quoteId: QuoteId;
  technicianId: TechnicianId;
  managerId: ManagerId;
  startAt: Date;
}

export async function assignQuote(tx: Tx, input: AssignInput): Promise<Job> {
  const endAt = new Date(input.startAt.getTime() + 2 * 60 * 60 * 1000);

  let job: Job;
  try {
    job = await tx.job.create({
      data: {
        quoteId: input.quoteId,
        technicianId: input.technicianId,
        managerId: input.managerId,
        startAt: input.startAt,
        endAt,
        status: 'scheduled',
      },
    });
  } catch (e) {
    // SQLSTATE 23P01 = exclusion_violation (GiST EXCLUDE on technician schedule)
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      (e.meta?.['code'] === '23P01' || e.message.includes('23P01'))
    ) {
      throw new ConflictError('slot_taken', {
        technicianId: input.technicianId,
        window: { startAt: input.startAt, endAt },
      });
    }
    // P2003 = FK violation. References a manager/technician/quote that no longer exists.
    // Most common cause: stale cookie (deleted/reseeded user) or stale UI state.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
      const meta = (e.meta ?? {}) as { constraint?: string; field_name?: string };
      throw new ConflictError('stale_reference', {
        constraint: meta.constraint ?? meta.field_name ?? 'unknown',
      });
    }
    // P2002 = unique violation. Most likely uq_job_quote_active — the quote was already
    // assigned (e.g., another tab/manager assigned it between page load and submit).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictError('quote_already_assigned', { quoteId: input.quoteId });
    }
    throw e;
  }

  await tx.quote.update({ where: { id: input.quoteId }, data: { status: 'scheduled' } });

  await writeNotification(tx, {
    kind: 'job_assigned',
    recipientType: 'technician',
    recipientId: input.technicianId,
    jobId: job.id as JobId,
    payload: { jobId: job.id, quoteId: input.quoteId, startAt: input.startAt, endAt },
  });

  return job;
}

export async function cancelJob(
  tx: Tx,
  id: JobId,
  _actor: { kind: 'technician' | 'manager'; id: string },
): Promise<Job> {
  const updated = await tx.job.update({
    where: { id },
    data: { status: 'cancelled' },
  });

  await tx.quote.update({ where: { id: updated.quoteId }, data: { status: 'open' } });

  return updated;
}
