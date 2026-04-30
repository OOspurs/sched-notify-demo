import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withTransaction } from '@/lib/db/transaction';
import { assignQuote } from '@/lib/services/assignment';
import { listJobsByDate, listJobsInRange } from '@/lib/services/jobs';
import { AssignJobInput } from '@/lib/validators';
import { requireUser } from '@/lib/auth';
import { asManagerId, asQuoteId, asTechnicianId } from '@/lib/db/ids';
import { ConflictError } from '@/lib/errors';
import { mapError } from '@/app/api/_errors';

const DateRe = /^\d{4}-\d{2}-\d{2}$/;
const Query = z.union([
  z.object({ date: z.string().regex(DateRe) }),
  z.object({ from: z.string().regex(DateRe), to: z.string().regex(DateRe) }),
]);

export async function GET(req: NextRequest) {
  try {
    await requireUser();
    const params = Query.parse(Object.fromEntries(req.nextUrl.searchParams));
    const jobs = 'date' in params
      ? await listJobsByDate(params.date)
      : await listJobsInRange(params.from, params.to);
    return NextResponse.json({ jobs });
  } catch (e) {
    return mapError(e);
  }
}

// Prisma v7 + driver adapter throws DriverAdapterError (not PrismaClientKnownRequestError)
// for pg exclusion violations; detect by cause.code from the pg driver.
function isSlotConflict(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const cause = (e as { cause?: { code?: unknown } }).cause;
  return cause?.code === '23P01';
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser('manager');
    const body = AssignJobInput.parse(await req.json());

    try {
      const job = await withTransaction((tx) =>
        assignQuote(tx, {
          quoteId:      asQuoteId(body.quoteId),
          technicianId: asTechnicianId(body.technicianId),
          managerId:    asManagerId(user.id),
          startAt:      body.startAt,
        }),
      );
      return NextResponse.json(job, { status: 201 });
    } catch (txErr) {
      if (txErr instanceof ConflictError) {
        const meta = typeof txErr.meta === 'object' && txErr.meta !== null
          ? (txErr.meta as Record<string, unknown>)
          : {};
        return NextResponse.json({ error: txErr.code, ...meta }, { status: 409 });
      }
      if (isSlotConflict(txErr)) {
        const endAt = new Date(body.startAt.getTime() + 2 * 60 * 60 * 1000);
        return NextResponse.json({
          error: 'slot_taken',
          technicianId: body.technicianId,
          window: { startAt: body.startAt.toISOString(), endAt: endAt.toISOString() },
        }, { status: 409 });
      }
      return mapError(txErr);
    }
  } catch (e) {
    return mapError(e);
  }
}
