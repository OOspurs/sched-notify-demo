import { redirect } from 'next/navigation';
import { getCurrentUser, requireValidUser } from '@/lib/auth';
import { listJobsInRange } from '@/lib/services/jobs';
import { ManageClient, type ManageJob } from './manage-client';

function monthBounds(year: number, monthIdx0: number): { from: string; to: string } {
  // Half-open [from, to). monthIdx0 is 0-based.
  const start = new Date(Date.UTC(year, monthIdx0, 1));
  const end = new Date(Date.UTC(year, monthIdx0 + 1, 1));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

export default async function ManagePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (user.kind !== 'manager') redirect('/schedule');
  await requireValidUser('manager');

  const now = new Date();
  const { from, to } = monthBounds(now.getUTCFullYear(), now.getUTCMonth());
  const jobs = await listJobsInRange(from, to);

  const initialJobs: ManageJob[] = jobs.map((j) => ({
    id: j.id,
    startAt: j.startAt.toISOString(),
    endAt: j.endAt.toISOString(),
    status: j.status,
    quote: { id: j.quote.id, title: j.quote.title, customerName: j.quote.customerName },
    technician: { id: j.technician.id, name: j.technician.name },
    manager: { id: j.manager.id, name: j.manager.name },
  }));

  // key={user.id} forces a remount when the cookie identity changes so
  // ManageClient's local state (jobs, selected day…) doesn't carry over.
  return (
    <ManageClient
      key={user.id}
      initialYear={now.getUTCFullYear()}
      initialMonth={now.getUTCMonth()}
      initialJobs={initialJobs}
    />
  );
}
