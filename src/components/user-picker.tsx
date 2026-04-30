'use client';

import { useRouter } from 'next/navigation';

type User =
  | { kind: 'manager'; id: string; name: string }
  | { kind: 'technician'; id: string; name: string };

type UserPickerProps = {
  users: User[];
  current: User | null;
};

export function UserPicker({ users, current }: UserPickerProps) {
  const router = useRouter();

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value;
    const user = users.find((u) => u.id === value);
    if (!user) return;
    // httpOnly in real impl; client-write acceptable for demo stub per plan notes
    document.cookie = `sched_current_user=${JSON.stringify({ kind: user.kind, id: user.id })}; path=/; samesite=lax`;
    router.refresh();
  }

  return (
    <div className="relative">
      <div
        className="flex items-center gap-2 px-[10px] py-[6px] pl-2 border border-[var(--border)] rounded-[6px] bg-[var(--bg)] text-[13px] cursor-pointer text-[var(--text-1)] hover:bg-[var(--bg-alt)] hover:border-[var(--border-strong)]"
        style={{ pointerEvents: 'none' }}
      >
        {current && (
          <span className="text-[10px] text-[var(--text-2)] uppercase tracking-[0.08em] font-semibold bg-[var(--bg-alt)] px-[6px] py-[2px] rounded-[3px]">
            {current.kind === 'manager' ? 'Manager' : 'Technician'}
          </span>
        )}
        <span>{current?.name ?? 'Select user'}</span>
        <span className="text-[var(--text-3)] text-[10px]">▾</span>
      </div>
      <select
        className="absolute inset-0 opacity-0 w-full cursor-pointer"
        value={current?.id ?? ''}
        onChange={handleChange}
        aria-label="Switch user"
      >
        <optgroup label="Managers">
          {users
            .filter((u) => u.kind === 'manager')
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </optgroup>
        <optgroup label="Technicians">
          {users
            .filter((u) => u.kind === 'technician')
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </optgroup>
      </select>
    </div>
  );
}
