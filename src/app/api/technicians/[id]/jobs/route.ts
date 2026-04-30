import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/client';
import { requireUser } from '@/lib/auth';
import { mapError } from '@/app/api/_errors';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // requireUser() and params resolution are independent — race them.
    const [, { id }] = await Promise.all([requireUser(), params]);
    const jobs = await prisma.job.findMany({
      where: { technicianId: id, deletedAt: null },
      orderBy: { startAt: 'asc' },
      take: 500,
    });
    return NextResponse.json({ jobs });
  } catch (e) {
    return mapError(e);
  }
}
