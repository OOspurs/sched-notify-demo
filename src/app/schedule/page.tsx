import { redirect } from 'next/navigation';
import { getCurrentUser, requireValidUser } from '@/lib/auth';
import { prisma } from '@/lib/db/client';
import { ScheduleClient } from './schedule-client';

type Job = {
  id: string;
  quoteId: string;
  startAt: string;
  endAt: string;
  status: string;
  // Last DB write to this job. For completed jobs this is effectively the
  // completion time (no further mutations happen after status flips).
  // Used in JobCard so the displayed timestamp is stable across re-renders.
  updatedAt: string;
  quoteTitle: string;
  customerName: string | null;
  managerId: string;
  managerName: string;
};

export default async function SchedulePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (user.kind !== 'technician') redirect('/dispatch');
  await requireValidUser('technician');

  const jobs = await prisma.job.findMany({
    where: { technicianId: user.id, deletedAt: null, status: { not: 'cancelled' } },
    orderBy: { startAt: 'asc' },
    include: {
      quote: { select: { title: true, customerName: true } },
      manager: { select: { name: true } },
    },
  });

  const serialized: Job[] = jobs.map((j) => ({
    id: j.id,
    quoteId: j.quoteId,
    startAt: j.startAt.toISOString(),
    endAt: j.endAt.toISOString(),
    status: j.status,
    updatedAt: j.updatedAt.toISOString(),
    quoteTitle: j.quote.title,
    customerName: j.quote.customerName,
    managerId: j.managerId,
    managerName: j.manager.name,
  }));

  // key={user.id} forces a remount when the cookie identity changes so
  // ScheduleClient's useState(initialJobs) doesn't leak the previous user's
  // jobs through the soft-nav cache.
  return <ScheduleClient key={user.id} jobs={serialized} technicianId={user.id} />;
}
