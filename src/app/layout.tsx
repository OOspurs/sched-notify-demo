import type { Metadata } from 'next';
import { Geist, Inter, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import { getCurrentUserWithName } from '@/lib/auth';
import { listAllAppUsers } from '@/lib/services/users';
import { UserPicker } from '@/components/user-picker';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono' });

export const metadata: Metadata = {
  title: 'sched-notify',
  description: 'Field job scheduling and dispatch',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Both helpers are wrapped in React.cache, so any page that also calls
  // requireValidUser / listAllAppUsers shares this single roundtrip.
  const [users, current] = await Promise.all([listAllAppUsers(), getCurrentUserWithName()]);

  const role = current?.kind;

  return (
    <html lang="en" className={`${geist.variable} ${inter.variable} ${jetbrainsMono.variable} h-full`}>
      <body className="min-h-full flex flex-col">
        <header
          className="h-[52px] border-b border-[var(--border)] flex items-center justify-between px-5 bg-[var(--bg)] sticky top-0 z-10"
        >
          <div className="flex items-center gap-7">
            <Link
              href="/"
              className="font-mono text-[13px] font-medium text-[var(--text-1)] tracking-[-0.01em]"
            >
              sched<span className="text-[var(--primary)] px-[1px]">·</span>notify
            </Link>
            <nav className="flex gap-[2px]">
              <Link
                href="/dispatch"
                className={`px-3 py-[6px] text-[13px] font-medium rounded-[6px] no-underline transition-colors ${
                  role === 'manager'
                    ? 'text-[var(--text-1)] bg-[var(--bg-alt)]'
                    : 'text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]'
                }`}
              >
                Dispatch
              </Link>
              <Link
                href="/manage"
                className={`px-3 py-[6px] text-[13px] font-medium rounded-[6px] no-underline transition-colors ${
                  role === 'manager'
                    ? 'text-[var(--text-1)] bg-[var(--bg-alt)]'
                    : 'text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]'
                }`}
              >
                Manage
              </Link>
              <Link
                href="/schedule"
                className={`px-3 py-[6px] text-[13px] font-medium rounded-[6px] no-underline transition-colors ${
                  role === 'technician'
                    ? 'text-[var(--text-1)] bg-[var(--bg-alt)]'
                    : 'text-[var(--text-2)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-1)]'
                }`}
              >
                My Schedule
              </Link>
            </nav>
          </div>
          <UserPicker users={users} current={current} />
        </header>
        {children}
      </body>
    </html>
  );
}
