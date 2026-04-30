'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ymd, todayUtc } from '@/lib/time';
import { DayJobsTable } from '@/components/day-jobs-table';

function CancelJobButton({ jobId, onCancelled }: { jobId: string; onCancelled: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function onClick() {
    if (!confirm('Cancel this job? The slot will be freed and the quote returns to the open list.')) return;
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/jobs/${jobId}/cancel`, { method: 'POST' });
    setBusy(false);
    if (res.ok) { onCancelled(); return; }
    const body = await res.json().catch(() => ({}));
    setErr(String(body.error ?? `HTTP ${res.status}`));
  }
  return (
    <div className="inline-flex flex-col items-end">
      <button
        onClick={onClick}
        disabled={busy}
        className="px-[10px] py-[4px] text-[11px] font-medium border border-[var(--border)] rounded-[5px] text-[var(--status-conflict)] hover:bg-[var(--status-conflict-bg)] hover:border-[var(--status-conflict)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? 'Cancelling…' : 'Cancel'}
      </button>
      {err && <span className="text-[10px] font-mono text-[var(--status-conflict)] mt-[2px]">{err}</span>}
    </div>
  );
}

export type ManageJob = {
  id: string;
  startAt: string;
  endAt: string;
  status: string;
  quote: { id: string; title: string; customerName: string | null };
  technician: { id: string; name: string };
  manager: { id: string; name: string };
};

type Props = {
  initialYear: number;
  initialMonth: number;       // 0-based
  initialJobs: ManageJob[];
};

const TECH_PALETTE = [
  'var(--status-scheduled)',  // indigo-blue
  '#10B981',                  // emerald
  '#F59E0B',                  // amber
  '#EC4899',                  // pink
  '#8B5CF6',                  // violet
  '#06B6D4',                  // cyan
];

function monthLabel(year: number, monthIdx0: number): string {
  const names = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return `${names[monthIdx0]} ${year}`;
}

// Mon=0, Sun=6 — week starts Monday
function dowMonFirst(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

type Cell = {
  ymd: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
};

function buildGrid(year: number, monthIdx0: number): Cell[] {
  const first = new Date(Date.UTC(year, monthIdx0, 1));
  const lead = dowMonFirst(first);
  const daysInMonth = new Date(Date.UTC(year, monthIdx0 + 1, 0)).getUTCDate();
  const cells: Cell[] = [];
  const today = todayUtc();

  // Leading days from previous month
  for (let i = lead - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, monthIdx0, -i));
    cells.push({
      ymd: ymd(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: false,
      isToday: false,
    });
  }
  // Current month
  for (let d = 1; d <= daysInMonth; d++) {
    const id = ymd(year, monthIdx0, d);
    cells.push({ ymd: id, day: d, inMonth: true, isToday: id === today });
  }
  // Trailing days to fill 6 rows × 7 = 42 cells (consistent height)
  while (cells.length < 42) {
    const last = cells[cells.length - 1]!;
    const next = new Date(`${last.ymd}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    cells.push({
      ymd: ymd(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate()),
      day: next.getUTCDate(),
      inMonth: false,
      isToday: false,
    });
  }
  return cells;
}

export function ManageClient({ initialYear, initialMonth, initialJobs }: Props) {
  const [year, setYear] = useState(initialYear);
  const [monthIdx, setMonthIdx] = useState(initialMonth);
  const [jobs, setJobs] = useState<ManageJob[]>(initialJobs);
  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [selectedYmd, setSelectedYmd] = useState<string>(todayUtc);

  // Skip the very first render — initialJobs is already populated from the RSC.
  // Use a ref so re-deriving "is this the initial month" by value (which flips
  // back to true if the user navigates away and back) doesn't short-circuit
  // the refetch and leave us showing stale `jobs` state.
  const skipFirstFetch = useRef(true);
  useEffect(() => {
    if (skipFirstFetch.current) { skipFirstFetch.current = false; return; }
    let cancelled = false;
    setLoadStatus('loading');
    const from = ymd(year, monthIdx, 1);
    const last = new Date(Date.UTC(year, monthIdx + 1, 1)).toISOString().slice(0, 10);
    fetch(`/api/jobs?from=${from}&to=${last}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { jobs: ManageJob[] }) => {
        if (!cancelled) { setJobs(data.jobs); setLoadStatus('idle'); }
      })
      .catch(() => { if (!cancelled) setLoadStatus('error'); });
    return () => { cancelled = true; };
  }, [year, monthIdx]);

  const grid = useMemo(() => buildGrid(year, monthIdx), [year, monthIdx]);

  // Index jobs by ymd for fast lookup; assign each tech a stable color.
  // Set-based dedup avoids O(n²) Array.includes in the hot loop.
  const { jobsByDay, techColor } = useMemo(() => {
    const byDay = new Map<string, ManageJob[]>();
    const seen = new Set<string>();
    for (const j of jobs) {
      const k = j.startAt.slice(0, 10);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k)!.push(j);
      seen.add(j.technician.id);
    }
    const techIds = [...seen].sort();
    const tc = new Map<string, string>();
    techIds.forEach((id, i) => tc.set(id, TECH_PALETTE[i % TECH_PALETTE.length]!));
    return { jobsByDay: byDay, techColor: tc };
  }, [jobs]);

  const selectedJobs = jobsByDay.get(selectedYmd) ?? [];
  const selectedTechCount = new Set(selectedJobs.map((j) => j.technician.id)).size;

  function nav(delta: number) {
    let m = monthIdx + delta;
    let y = year;
    if (m < 0) { m += 12; y -= 1; }
    if (m > 11) { m -= 12; y += 1; }
    setMonthIdx(m);
    setYear(y);
  }

  return (
    <div className="flex flex-col px-5 py-6 max-w-[1200px] w-full mx-auto">
      {/* Header */}
      <div className="flex items-baseline justify-between pb-[18px] border-b border-[var(--border)]">
        <div>
          <div className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-1)]">
            Manage
          </div>
          <div className="mt-[4px] text-[13px] text-[var(--text-2)]">
            All non-cancelled jobs across all technicians.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => nav(-1)}
            className="px-3 py-[6px] text-[13px] border border-[var(--border)] rounded-[6px] hover:bg-[var(--bg-alt)] hover:border-[var(--border-strong)] transition-all"
          >
            ‹ Prev
          </button>
          <div className="font-display text-[15px] font-semibold tracking-[-0.01em] min-w-[160px] text-center">
            {monthLabel(year, monthIdx)}
            {loadStatus === 'loading' && <span className="ml-2 text-[11px] font-mono text-[var(--text-3)]">// loading</span>}
            {loadStatus === 'error' && <span className="ml-2 text-[11px] font-mono text-[var(--status-conflict)]">// failed</span>}
          </div>
          <button
            onClick={() => nav(1)}
            className="px-3 py-[6px] text-[13px] border border-[var(--border)] rounded-[6px] hover:bg-[var(--bg-alt)] hover:border-[var(--border-strong)] transition-all"
          >
            Next ›
          </button>
          <button
            onClick={() => {
              const d = new Date();
              setYear(d.getUTCFullYear());
              setMonthIdx(d.getUTCMonth());
              setSelectedYmd(todayUtc());
            }}
            className="ml-1 px-3 py-[6px] text-[13px] text-[var(--text-2)] hover:text-[var(--text-1)] transition-all"
          >
            Today
          </button>
        </div>
      </div>

      {/* Calendar grid */}
      <div className="mt-4 border border-[var(--border)] rounded-[8px] overflow-hidden">
        {/* DOW header */}
        <div className="grid grid-cols-7 bg-[var(--bg-alt)] border-b border-[var(--border)]">
          {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d) => (
            <div key={d} className="px-2 py-[6px] text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--text-2)]">
              {d}
            </div>
          ))}
        </div>

        {/* 6 rows × 7 cols */}
        <div className="grid grid-cols-7 grid-rows-6">
          {grid.map((cell, i) => {
            const dayJobs = jobsByDay.get(cell.ymd) ?? [];
            const seenInDay = new Set<string>();
            const techIdsInDay: string[] = [];
            for (const j of dayJobs) {
              if (!seenInDay.has(j.technician.id)) {
                seenInDay.add(j.technician.id);
                techIdsInDay.push(j.technician.id);
              }
            }
            const isSelected = cell.ymd === selectedYmd;
            const colEdge = i % 7 < 6 ? 'border-r' : '';
            const rowEdge = i < 35 ? 'border-b' : '';
            return (
              <button
                key={cell.ymd + i}
                onClick={() => setSelectedYmd(cell.ymd)}
                className={[
                  'relative h-[88px] text-left px-2 pt-[6px] pb-[6px] flex flex-col justify-between',
                  'border-[var(--border)]',
                  colEdge,
                  rowEdge,
                  cell.inMonth ? 'bg-[var(--bg)]' : 'bg-[var(--bg-alt)]',
                  isSelected ? 'ring-2 ring-[var(--primary)] ring-inset z-10' : '',
                  cell.isToday ? 'before:absolute before:top-1 before:right-1 before:w-[6px] before:h-[6px] before:rounded-full before:bg-[var(--primary)]' : '',
                  'hover:bg-[var(--bg-hover)] transition-colors',
                ].join(' ')}
              >
                {/* Top row: day number + count badge */}
                <div className="flex items-start justify-between">
                  <span className={[
                    'text-[12px] font-mono',
                    cell.inMonth ? 'text-[var(--text-1)]' : 'text-[var(--text-3)]',
                    cell.isToday ? 'font-semibold' : '',
                  ].join(' ')}>
                    {cell.day}
                  </span>
                  {dayJobs.length > 0 && (
                    <span className="text-[10px] font-mono font-semibold text-[var(--primary)] bg-[var(--primary-bg)] px-[5px] py-[1px] rounded-[3px]">
                      {dayJobs.length}
                    </span>
                  )}
                </div>

                {/* Bottom: per-tech color stripes */}
                {techIdsInDay.length > 0 && (
                  <div className="flex gap-[2px] mt-auto">
                    {techIdsInDay.slice(0, 6).map((tid) => (
                      <div
                        key={tid}
                        className="h-[3px] flex-1 rounded-[1px]"
                        style={{ backgroundColor: techColor.get(tid) ?? 'var(--text-3)' }}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Day detail panel */}
      <div className="mt-6 pt-4 border-t border-[var(--border)]">
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <div className="text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--text-2)]">
              Selected: {selectedYmd}
            </div>
            <div className="text-[12px] text-[var(--text-3)] mt-[2px]">
              {selectedJobs.length === 0
                ? 'No jobs scheduled.'
                : `${selectedJobs.length} job${selectedJobs.length === 1 ? '' : 's'} · ${selectedTechCount} technician${selectedTechCount === 1 ? '' : 's'}`}
            </div>
          </div>
        </div>

        {selectedJobs.length === 0 && (
          <div className="border border-dashed border-[var(--border)] rounded-[8px] py-8 text-center text-[13px] text-[var(--text-3)] font-mono">
            // nothing scheduled on {selectedYmd}
          </div>
        )}

        {selectedJobs.length > 0 && (
          <DayJobsTable
            jobs={selectedJobs}
            techColor={techColor}
            renderAction={(j) => (
              <CancelJobButton
                jobId={j.id}
                onCancelled={() => setJobs((prev) => prev.filter((x) => x.id !== j.id))}
              />
            )}
          />
        )}
      </div>
    </div>
  );
}
