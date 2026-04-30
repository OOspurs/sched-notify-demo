import { type NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/db/transaction';
import { completeJob } from '@/lib/services/jobs';
import { requireUser } from '@/lib/auth';
import { asJobId } from '@/lib/db/ids';
import { mapError } from '@/app/api/_errors';

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser('technician');
    const { id } = await params;
    const job = await withTransaction((tx) =>
      completeJob(tx, asJobId(id), { kind: user.kind, id: user.id }),
    );
    return NextResponse.json(job, { status: 200 });
  } catch (e) {
    return mapError(e);
  }
}
