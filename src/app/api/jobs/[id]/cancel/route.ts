import { type NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db/transaction';
import { cancelJob } from '@/lib/services/assignment';
import { requireUser } from '@/lib/auth';
import { asJobId } from '@/lib/db/ids';
import { mapError } from '@/app/api/_errors';

/**
 * POST /api/jobs/:id/cancel — manager cancels a scheduled job.
 *
 * Service-layer cancelJob:
 *   - flips job.status to 'cancelled' (frees the EXCLUDE slot)
 *   - reverts the parent quote.status to 'open' (back into the dispatch list)
 *
 * Why manager-only: cancelling another manager's assignment is an explicit
 * authority decision; technicians can mark their own jobs complete but not
 * un-assign themselves. Future: per-manager scoping (only the assigner can
 * cancel) — out of scope for take-home.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser('manager');
    const { id } = await params;
    const job = await withTransaction((tx) =>
      cancelJob(tx, asJobId(id), { kind: user.kind, id: user.id }),
    );
    return NextResponse.json(job, { status: 200 });
  } catch (e) {
    return mapError(e);
  }
}
