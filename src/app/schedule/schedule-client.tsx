'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DayBar } from '@/components/day-bar';
import { utcHM, toHourFloat, toUtcDateStr } from '@/lib/time';

type Job = {
  id: string;
  quoteId: string;
  startAt: string;
  endAt: string;
  status: string;
  updatedAt: string;
  quoteTitle: string;
  customerName: string | null;
  managerId: string;
  managerName: string;
};

type Filter = 'today' | 'upcoming' | 'completed';

const FILTER_VISIBLE: Record<Filter, string[]> = {
  today: ['today'],
  upcoming: ['today', 'upcoming'],
  completed: ['completed'],
};

function relativeLabel(startIso: string, status: string): string {
  if (status === 'completed') return 'done';
  const now = new Date();
  const start = new Date(startIso);
  const diffMs = start.getTime() - now.getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 0) return 'in progress';
  if (diffMin < 60) return `in ${diffMin}m`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `in ${diffH}h`;
  const diffD = Math.round(diffH / 24);
  return diffD === 1 ? '+ 1 day' : `+ ${diffD} days`;
}

const DAY_START = 8;
const DAY_END = 18;

type JobCardProps = {
  job: Job;
  isUpNext?: boolean;
  isCompleting: boolean;
  onComplete: () => void;
};

// Hoisted out of ScheduleClient so its identity is stable across parent
// re-renders. Defining a component inside another component creates a fresh
// component identity every render, which forces React to unmount + remount
// the entire subtree (losing focus, animations, scroll, and DOM state).
function JobCard({ job, isUpNext, isCompleting, onComplete }: JobCardProps) {
  const isCompleted = job.status === 'completed';
  const timeLabel = `${utcHM(job.startAt)} — ${utcHM(job.endAt)}`;
  const rel = relativeLabel(job.startAt, job.status);

  if (isCompleted) {
    return (
      <div className="border border-[var(--border)] border-dashed rounded-[8px] px-4 py-[14px] grid bg-[var(--bg-alt)]"
        style={{ gridTemplateColumns: '138px 1fr auto', gap: '16px', alignItems: 'center' }}>
        <div className="font-mono text-[13px] text-[var(--text-2)] leading-[1.35]">
          {timeLabel}
          <div className="font-sans text-[11px] text-[var(--text-3)] mt-[2px] uppercase tracking-[0.04em] font-medium">
            {rel}
          </div>
        </div>
        <div className="min-w-0">
          <div className="font-medium text-[var(--text-2)] text-[14px] tracking-[-0.005em] mb-[3px] overflow-hidden text-ellipsis whitespace-nowrap">
            {job.quoteTitle}
          </div>
          <div className="text-[12px] text-[var(--text-2)] flex gap-[10px] items-center">
            <span>{job.customerName}</span>
            <span className="text-[var(--text-3)]">·</span>
            <span>by {job.managerName}</span>
            <span className="text-[var(--text-3)]">·</span>
            <span className="font-mono text-[11px] text-[var(--text-3)]">{job.id.slice(0, 8)}</span>
          </div>
        </div>
        <div className="text-right font-mono text-[11px] text-[var(--text-3)] leading-[1.35]">
          <span className="block uppercase tracking-[0.06em] font-sans text-[9.5px] font-medium text-[var(--text-3)] mb-[2px]">completed</span>
          {job.updatedAt.slice(0, 16).replace('T', ' ')}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative border border-[var(--border)] rounded-[8px] px-4 py-[14px] grid bg-[var(--bg)] transition-[border-color] duration-[80ms] hover:border-[var(--border-strong)] ${
        isUpNext ? 'border-l-[3px] border-l-[var(--primary)] pl-[14px]' : ''
      }`}
      style={{
        gridTemplateColumns: '138px 1fr auto',
        gap: '16px',
        alignItems: 'center',
        background: isUpNext
          ? 'linear-gradient(90deg, var(--primary-bg) 0%, var(--bg) 60%)'
          : undefined,
      }}
    >
      {isUpNext && (
        <span className="absolute top-[-8px] left-[14px] bg-[var(--primary)] text-white text-[9.5px] font-bold uppercase tracking-[0.1em] px-[7px] py-[2px] rounded-[3px]">
          Up next
        </span>
      )}
      <div className="font-mono text-[13px] text-[var(--text-1)] leading-[1.35]">
        {timeLabel}
        <div className="font-sans text-[11px] text-[var(--text-3)] mt-[2px] uppercase tracking-[0.04em] font-medium">
          {rel}
        </div>
      </div>
      <div className="min-w-0">
        <div
          className={`font-medium text-[var(--text-1)] tracking-[-0.005em] mb-[3px] overflow-hidden text-ellipsis whitespace-nowrap ${
            isUpNext ? 'text-[15px] font-semibold' : 'text-[14px]'
          }`}
        >
          {job.quoteTitle}
        </div>
        <div className="text-[12px] text-[var(--text-2)] flex gap-[10px] items-center">
          <span>{job.customerName}</span>
          <span className="text-[var(--text-3)]">·</span>
          <span>by {job.managerName}</span>
          <span className="text-[var(--text-3)]">·</span>
          <span className="font-mono text-[11px] text-[var(--text-3)]">{job.id.slice(0, 8)}</span>
        </div>
      </div>
      <div className="flex items-center gap-[10px]">
        <span className="inline-flex items-center gap-[5px] text-[10.5px] font-semibold uppercase tracking-[0.08em] px-2 py-[3px] rounded-[4px] bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled)]">
          <span className="w-[5px] h-[5px] rounded-full bg-current" />
          scheduled
        </span>
        <button
          onClick={onComplete}
          disabled={isCompleting}
          className="px-[11px] py-[6px] border border-[var(--border)] rounded-[6px] text-[12px] font-medium bg-[var(--primary)] text-white border-[var(--primary)] cursor-pointer hover:bg-[var(--primary-hover)] hover:border-[var(--primary-hover)] transition-all duration-[80ms] whitespace-nowrap disabled:opacity-60"
        >
          {isCompleting ? '…' : 'Mark complete'}
        </button>
      </div>
    </div>
  );
}

type Props = {
  jobs: Job[];
  technicianId: string;
};

export function ScheduleClient({ jobs: initialJobs, technicianId: _technicianId }: Props) {
  const router = useRouter();
  const [jobs, setJobs] = useState(initialJobs);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('today');

  const today = new Date().toISOString().slice(0, 10);

  // Single pass over jobs — partitions into today/upcoming/completed and
  // derives the upcoming-range bookends. Replaces three sequential filters
  // plus two extra toUtcDateStr calls.
  const {
    todayJobs,
    upcomingJobs,
    completedJobs,
    upcomingFirstDate,
    upcomingLastDate,
    upNextJob,
  } = useMemo(() => {
    const todayJ: Job[] = [];
    const upcomingJ: Job[] = [];
    const completedJ: Job[] = [];
    for (const j of jobs) {
      if (j.status === 'completed') {
        completedJ.push(j);
        continue;
      }
      const d = toUtcDateStr(j.startAt);
      if (d === today) todayJ.push(j);
      else if (d > today) upcomingJ.push(j);
    }
    return {
      todayJobs: todayJ,
      upcomingJobs: upcomingJ,
      completedJobs: completedJ,
      upcomingFirstDate: upcomingJ[0] ? toUtcDateStr(upcomingJ[0].startAt) : null,
      upcomingLastDate: upcomingJ.length > 1 ? toUtcDateStr(upcomingJ[upcomingJ.length - 1]!.startAt) : null,
      upNextJob: todayJ[0],
    };
  }, [jobs, today]);

  // Day-at-a-glance blocks for today
  const todayBlocks = todayJobs.map((j) => ({
    startH: toHourFloat(j.startAt),
    endH: toHourFloat(j.endAt),
    label: j.quoteTitle,
    tone: (j.status === 'completed' ? 'completed' : 'scheduled') as 'scheduled' | 'completed',
  }));

  // Use UTC so the marker stays consistent with job-block positioning and
  // axis labels (which are all UTC). Mixing local + UTC misplaces the marker
  // by the viewer's TZ offset (e.g. +10h in Brisbane).
  const now = new Date();
  const nowHour = now.getUTCHours() + now.getUTCMinutes() / 60;
  const nowInRange = nowHour >= DAY_START && nowHour <= DAY_END;

  async function markComplete(id: string) {
    setCompletingId(id);
    const res = await fetch(`/api/jobs/${id}/complete`, { method: 'POST' });
    setCompletingId(null);
    if (res.ok) {
      // Bump updatedAt locally so the completed-card shows "now" instead of
      // the original assignment timestamp until router.refresh() lands the
      // real server value.
      const nowIso = new Date().toISOString();
      setJobs((prev) =>
        prev.map((j) => (j.id === id ? { ...j, status: 'completed', updatedAt: nowIso } : j)),
      );
      router.refresh();
    }
  }

  const visibleSections = FILTER_VISIBLE[filter];

  const todayCount = todayJobs.length;
  const upcomingCount = upcomingJobs.length;
  const completedCount = completedJobs.length;

  return (
    <div className="flex flex-col flex-1">
      {/* Page header */}
      <div className="px-5 pt-6 border-b border-[var(--border)]">
        <div className="flex justify-between items-end pb-[14px]">
          <div>
            <div className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-1)]">
              My Schedule
            </div>
            <div className="mt-1 text-[13px] text-[var(--text-2)]">
              {todayCount + upcomingCount} jobs scheduled · {completedCount} completed recently
            </div>
          </div>
          <div className="flex gap-[2px] bg-[var(--bg-alt)] p-[3px] rounded-[7px] border border-[var(--border)]">
            {(['today', 'upcoming', 'completed'] as Filter[]).map((f) => {
              const count = f === 'today' ? todayCount : f === 'upcoming' ? upcomingCount : completedCount;
              return (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-[11px] py-[5px] border-none text-[12px] font-medium cursor-pointer rounded-[5px] transition-colors ${
                    filter === f
                      ? 'bg-[var(--bg)] text-[var(--text-1)] shadow-[0_0_0_1px_var(--border)]'
                      : 'bg-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                  }`}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                  <span className="ml-1 font-mono text-[var(--text-3)] text-[11px]">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <main className="px-5 py-5 max-w-[920px]">
        {/* Today section */}
        {visibleSections.includes('today') && (
          <section className="mb-7">
            <div className="flex items-baseline gap-3 mb-[10px] pb-2 border-b border-[var(--border)]">
              <span className="font-display text-[13px] font-semibold text-[var(--text-1)] tracking-[-0.01em]">Today</span>
              <span className="font-mono text-[11px] text-[var(--text-3)]">{today}</span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-3)]">{todayCount} jobs</span>
            </div>

            {/* Day at a glance */}
            {todayJobs.length > 0 && (
              <div className="mb-[18px]">
                <div className="flex justify-between items-baseline mb-2">
                  <span className="text-[11px] uppercase tracking-[0.06em] text-[var(--text-2)] font-semibold">
                    Day at a glance
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-3)]">
                    <b className="text-[var(--text-1)] font-medium">{completedJobs.length}</b> done ·{' '}
                    <b className="text-[var(--text-1)] font-medium">{todayCount}</b> ahead
                  </span>
                </div>
                <DayBar
                  rangeStart={DAY_START}
                  rangeEnd={DAY_END}
                  blocks={todayBlocks}
                  {...(nowInRange ? { nowMarker: nowHour } : {})}
                />
              </div>
            )}

            <div className="flex flex-col gap-2">
              {todayJobs.length === 0 ? (
                <div className="py-10 text-center text-[var(--text-3)] text-[13px] border border-dashed border-[var(--border)] rounded-[8px] font-mono">
                  <span className="block text-[22px] opacity-50 mb-[6px]">📅</span>
                  // no jobs today
                </div>
              ) : (
                todayJobs.map((j) => (
                  <JobCard
                    key={j.id}
                    job={j}
                    isUpNext={j.id === upNextJob?.id}
                    isCompleting={completingId === j.id}
                    onComplete={() => markComplete(j.id)}
                  />
                ))
              )}
            </div>
          </section>
        )}

        {/* Upcoming section */}
        {visibleSections.includes('upcoming') && upcomingJobs.length > 0 && (
          <section className="mb-7">
            <div className="flex items-baseline gap-3 mb-[10px] pb-2 border-b border-[var(--border)]">
              <span className="font-display text-[13px] font-semibold text-[var(--text-1)] tracking-[-0.01em]">Upcoming</span>
              <span className="font-mono text-[11px] text-[var(--text-3)]">
                {upcomingLastDate ? `${upcomingFirstDate} → ${upcomingLastDate}` : upcomingFirstDate}
              </span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-3)]">{upcomingJobs.length} jobs</span>
            </div>
            <div className="flex flex-col gap-2">
              {upcomingJobs.map((j) => (
                <JobCard
                  key={j.id}
                  job={j}
                  isCompleting={completingId === j.id}
                  onComplete={() => markComplete(j.id)}
                />
              ))}
            </div>
          </section>
        )}

        {/* Completed section */}
        {visibleSections.includes('completed') && (
          <section className="mb-3">
            <div className="flex items-baseline gap-3 mb-[10px] pb-2 border-b border-[var(--border)]">
              <span className="font-display text-[13px] font-semibold text-[var(--text-1)] tracking-[-0.01em]">Recently completed</span>
              <span className="font-mono text-[11px] text-[var(--text-3)]">last 7 days</span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-3)]">{completedCount} jobs</span>
            </div>
            <div className="flex flex-col gap-2">
              {completedJobs.length === 0 ? (
                <div className="py-10 text-center text-[var(--text-3)] text-[13px] border border-dashed border-[var(--border)] rounded-[8px] font-mono">
                  // no completed jobs yet
                </div>
              ) : (
                completedJobs.map((j) => (
                  <JobCard
                    key={j.id}
                    job={j}
                    isCompleting={completingId === j.id}
                    onComplete={() => markComplete(j.id)}
                  />
                ))
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
