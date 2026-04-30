import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listAllAppUsers } from '@/lib/services/users';
import { UserPicker } from '@/components/user-picker';

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  // Cheap reads run in parallel; both are React.cache-wrapped so the layout
  // (which also called listAllAppUsers + getCurrentUser) gets cache hits.
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const isStale = params.session === 'stale';

  // Skip auto-redirect when arriving with ?session=stale — the dispatch/schedule
  // pages bounced us here because the cookie's user_id no longer exists in the
  // DB. Show the picker so the user can select a fresh identity (which will
  // overwrite the stale cookie). Without this guard, we'd loop:
  //   / → /dispatch → requireValidUser fails → /?session=stale → / → ...
  if (!isStale) {
    if (user?.kind === 'manager') redirect('/dispatch');
    if (user?.kind === 'technician') redirect('/schedule');
  }

  const users = await listAllAppUsers();

  return (
    <main className="flex flex-1 items-center justify-center bg-[var(--bg-alt)]">
      <div className="bg-[var(--bg)] border border-[var(--border)] rounded-[8px] p-8 max-w-sm w-full mx-4 text-center">
        <div className="font-mono text-[13px] font-medium text-[var(--text-1)] mb-1">
          sched<span className="text-[var(--primary)] px-[1px]">·</span>notify
        </div>
        {isStale ? (
          <p className="text-[13px] text-[var(--status-conflict)] mb-6">
            Your previous session referenced a user that no longer exists.
            <br />
            Please pick a fresh identity.
          </p>
        ) : (
          <p className="text-[13px] text-[var(--text-2)] mb-6">Select a user to continue</p>
        )}
        <UserPicker users={users} current={null} />
      </div>
    </main>
  );
}
