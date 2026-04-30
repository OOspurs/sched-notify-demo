import { redirect } from 'next/navigation';
import { getCurrentUser, requireValidUser } from '@/lib/auth';
import { listOpenQuotes } from '@/lib/services/quotes';
import { listTechnicians } from '@/lib/services/technicians';
import { DispatchClient } from './dispatch-client';

export default async function DispatchPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/');
  if (user.kind !== 'manager') redirect('/schedule');
  // Validate the cookie's user_id still exists in DB; clears cookie + redirects /
  // if the user was deleted/reseeded since the cookie was set.
  await requireValidUser('manager');

  const [quotes, technicians] = await Promise.all([
    listOpenQuotes(),
    listTechnicians(),
  ]);

  // key={user.id} forces a remount when the cookie identity changes so
  // DispatchClient's local state (selectedId, dayJobs, status…) doesn't carry
  // over from a previous manager into the new manager's session.
  return (
    <DispatchClient
      key={user.id}
      quotes={quotes.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description,
        customerName: q.customerName,
      }))}
      technicians={technicians}
      managerId={user.id}
    />
  );
}
