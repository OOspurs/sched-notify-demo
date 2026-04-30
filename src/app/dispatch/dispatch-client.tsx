'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { DayBar } from '@/components/day-bar';
import { DayJobsTable } from '@/components/day-jobs-table';
import { utcHM, toUtcDateStr, toHourFloat, addHours } from '@/lib/time';

type DayJob = {
  id: string;
  startAt: string;
  endAt: string;
  status: string;
  quote: { id: string; title: string; customerName: string | null };
  technician: { id: string; name: string };
  manager: { id: string; name: string };
};

type Quote = {
  id: string;
  title: string;
  description: string | null;
  customerName: string | null;
};

type Technician = {
  id: string;
  name: string;
  email: string;
};

type ConflictBody = {
  error: 'slot_taken';
  technicianId: string;
  window: { startAt: string; endAt: string };
};

type ErrorBody = {
  status: number;
  error?: string;
  [k: string]: unknown;
};

type Status = 'idle' | 'submitting' | 'success' | 'conflict' | 'error';

type Props = {
  quotes: Quote[];
  technicians: Technician[];
  managerId: string;
};

const DAY_START = 8;
const DAY_END = 18;

type ErrorEntry = { title: string; body: (b: ErrorBody) => ReactNode };

const ERROR_DISPLAY: Record<string, ErrorEntry> = {
  unauthorized: {
    title: 'Not signed in (401)',
    body: () => <>Pick a user from the top-right dropdown.</>,
  },
  forbidden: {
    title: 'Wrong role for this action (403)',
    body: () => <>This action requires a different role.</>,
  },
  stale_reference: {
    title: 'Session out of date (409)',
    body: () => (
      <>
        Your session points at a manager/technician/quote that no longer exists
        (likely deleted or reseeded). Click below to clear the cookie and pick a
        fresh user.
        <button
          onClick={() => {
            document.cookie = 'sched_current_user=; path=/; max-age=0';
            window.location.href = '/';
          }}
          className="ml-2 underline font-mono text-[12px] text-[var(--status-conflict)] hover:text-[var(--text-1)]"
        >
          clear &amp; re-pick
        </button>
      </>
    ),
  },
  quote_already_assigned: {
    title: 'Quote already assigned (409)',
    body: () => <>This quote was already assigned by someone else. Refresh the page to see the latest open list.</>,
  },
  invalid_input: {
    title: 'Invalid input (400)',
    body: (b) => (
      <>
        Form input failed validation:{' '}
        <span className="font-mono text-[12px]">{JSON.stringify(b['issues'] ?? b)}</span>
      </>
    ),
  },
};

export function DispatchClient({ quotes, technicians, managerId: _managerId }: Props) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string>(quotes[0]?.id ?? '');
  const [techId, setTechId] = useState<string>(technicians[0]?.id ?? '');
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState<string>('09:00');
  const [status, setStatus] = useState<Status>('idle');
  const [conflict, setConflict] = useState<ConflictBody | null>(null);
  const [existingJobs, setExistingJobs] = useState<DayJob[]>([]);
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [errorBody, setErrorBody] = useState<ErrorBody | null>(null);

  // After a successful assign, router.refresh() drops the assigned quote from
  // props.quotes. selectedId still points at the gone quote → form unmounts →
  // success banner disappears. Auto-advance to the next quote so the workflow
  // continues and the success banner (rendered above the form) stays visible.
  useEffect(() => {
    if (selectedId && !quotes.find((q) => q.id === selectedId)) {
      setSelectedId(quotes[0]?.id ?? '');
    }
  }, [quotes, selectedId]);

  // Auto-dismiss success message after 8s so it doesn't linger forever
  useEffect(() => {
    if (status !== 'success') return;
    const t = setTimeout(() => { setSuccessMsg(''); setStatus('idle'); }, 8_000);
    return () => clearTimeout(t);
  }, [status]);

  const [dayJobs, setDayJobs] = useState<DayJob[]>([]);
  const [dayJobsStatus, setDayJobsStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  // Bumped after each successful assign so the day-jobs panel refetches
  // without making `status` a dependency (which would refire the fetch on
  // every transient submitting/idle/error transition).
  const [dayJobsRev, setDayJobsRev] = useState(0);

  // Load all jobs on the selected date so manager sees the global picture
  // before assigning. Refreshes when date changes or after a successful assign.
  useEffect(() => {
    let cancelled = false;
    setDayJobsStatus('loading');
    fetch(`/api/jobs?date=${date}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { jobs: DayJob[] }) => {
        if (!cancelled) {
          setDayJobs(data.jobs);
          setDayJobsStatus('idle');
        }
      })
      .catch(() => { if (!cancelled) setDayJobsStatus('error'); });
    return () => { cancelled = true; };
  }, [date, dayJobsRev]);

  const selectedQuote = quotes.find((q) => q.id === selectedId);
  const selectedTech = technicians.find((t) => t.id === techId);
  const endTime = addHours(startTime, 2);
  const windowDisplay = `${date} · ${startTime} — ${endTime}`;

  async function onSubmit() {
    if (!selectedQuote || !selectedTech) return;
    setStatus('submitting');
    setConflict(null);
    setErrorBody(null);

    // Treat user input as UTC so demo seeds (UTC) align with form inputs.
    // For multi-tz production, switch to local + display tz hint.
    const startAt = new Date(`${date}T${startTime}:00Z`).toISOString();

    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quoteId: selectedId, technicianId: techId, startAt }),
    });

    // Best-effort body parse; some 5xx may not be JSON
    let body: Record<string, unknown> = {};
    try { body = (await res.json()) as Record<string, unknown>; } catch { /* ignore */ }

    if (res.status === 201) {
      setSuccessMsg(`${selectedQuote.title} → ${selectedTech.name}  ${date}  ${startTime} — ${endTime}`);
      setStatus('success');
      setDayJobsRev((r) => r + 1);
      router.refresh();
      return;
    }

    if (res.status === 409 && body['error'] === 'slot_taken') {
      setConflict(body as unknown as ConflictBody);
      // dayJobs is already loaded for the selected date — filter by tech to
      // get the same data that /api/technicians/{id}/jobs would have given,
      // saving a roundtrip.
      setExistingJobs(dayJobs.filter((j) => j.technician.id === techId));
      setStatus('conflict');
      return;
    }

    // Everything else (incl. 409 stale_reference / quote_already_assigned, 4xx, 5xx)
    // surfaces the structured error so the user can act on it.
    setErrorBody({ status: res.status, ...body });
    setStatus('error');
  }

  function onCancel() {
    // Reset form to defaults — what a user expects from "Cancel"
    setStatus('idle');
    setConflict(null);
    setSuccessMsg('');
    setErrorBody(null);
    setExistingJobs([]);
    setTechId(technicians[0]?.id ?? '');
    setDate(new Date().toISOString().slice(0, 10));
    setStartTime('09:00');
  }

  return (
    <div className="flex flex-col flex-1" style={{ minHeight: 0 }}>
      {/* Page header */}
      <div className="px-5 py-6 pb-[18px] border-b border-[var(--border)]">
        <div className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-1)]">
          Dispatch
        </div>
        <div className="mt-1 text-[13px] text-[var(--text-2)]">
          Assign open quotes to a technician&apos;s calendar.
        </div>
      </div>

      {/* Two-column layout */}
      <div
        className="grid flex-1"
        style={{ gridTemplateColumns: 'minmax(380px, 0.42fr) 1fr', minHeight: 0 }}
      >
        {/* Left pane — quote list */}
        <aside
          className="overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-alt)]"
        >
          <div className="sticky top-0 z-[1] flex justify-between items-center px-[18px] py-3 text-[11px] font-semibold text-[var(--text-2)] uppercase tracking-[0.06em] border-b border-[var(--border)] bg-[var(--bg-alt)]">
            <span>Open quotes</span>
            <span className="font-mono text-[var(--text-3)] font-medium">{quotes.length}</span>
          </div>
          {quotes.map((q) => (
            <button
              key={q.id}
              onClick={() => { setSelectedId(q.id); setStatus('idle'); setConflict(null); }}
              className={`w-full text-left px-[18px] py-[13px] border-b border-[var(--border)] cursor-pointer bg-[var(--bg-alt)] border-l-2 transition-[background,border-left-color] duration-[80ms] hover:bg-[var(--bg)] ${
                q.id === selectedId
                  ? 'bg-[var(--bg)] border-l-[var(--primary)]'
                  : 'border-l-transparent'
              }`}
            >
              <div className="font-medium text-[var(--text-1)] text-[14px] mb-[3px] tracking-[-0.005em]">
                {q.title}
              </div>
              <div className="flex gap-[10px] text-[12px] text-[var(--text-2)] items-center">
                <span>{q.customerName}</span>
                <span className="font-mono text-[var(--text-3)] text-[11px]">{q.id.slice(0, 8)}</span>
              </div>
              {q.description && (
                <div className="mt-[6px] text-[12px] text-[var(--text-3)] leading-[1.5] line-clamp-1">
                  {q.description}
                </div>
              )}
            </button>
          ))}
        </aside>

        {/* Right pane — form */}
        <main className="overflow-y-auto bg-[var(--bg)] p-7">
          {/* Persistent success banner — survives router.refresh quote removal */}
          {status === 'success' && successMsg && (
            <div className="mb-5 max-w-[560px] border border-[var(--status-completed)] bg-[var(--status-completed-bg)] rounded-[8px] px-4 py-[14px]">
              <div className="flex gap-[10px] items-start">
                <svg className="w-4 h-4 flex-shrink-0 mt-[1px] text-[var(--status-completed)]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div>
                  <div className="text-[13px] font-semibold text-[var(--status-completed)] mb-[3px]">
                    Job assigned · 201 Created
                  </div>
                  <div className="text-[13px] text-[var(--text-1)] leading-[1.55]">
                    {successMsg}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Empty state when all quotes are assigned (no selection possible) */}
          {!selectedQuote && quotes.length === 0 && (
            <div className="max-w-[560px] border border-dashed border-[var(--border)] rounded-[8px] py-10 text-center text-[13px] text-[var(--text-3)] font-mono">
              // No open quotes to dispatch
              <div className="mt-2 text-[11px] text-[var(--text-3)]">
                Visit{' '}
                <a href="/manage" className="underline text-[var(--text-2)] hover:text-[var(--primary)]">
                  /manage
                </a>{' '}
                to view existing assignments.
              </div>
            </div>
          )}

          {selectedQuote && (
            <div className="max-w-[560px]">
              {/* Form header */}
              <div className="pb-5 border-b border-[var(--border)] mb-6">
                <div className="text-[11px] text-[var(--text-3)] uppercase tracking-[0.06em] font-semibold mb-[6px]">
                  Assigning quote
                </div>
                <div className="font-display text-[19px] font-semibold tracking-[-0.015em] text-[var(--text-1)] mb-[6px]">
                  {selectedQuote.title}
                </div>
                <div className="text-[13px] text-[var(--text-2)]">
                  {selectedQuote.customerName}
                  <span className="font-mono text-[12px] text-[var(--text-3)] ml-[6px]">
                    {selectedQuote.id.slice(0, 8)}
                  </span>
                </div>
                {selectedQuote.description && (
                  <div className="mt-3 text-[13px] text-[var(--text-2)] leading-[1.6]">
                    {selectedQuote.description}
                  </div>
                )}
              </div>

              {/* Form fields */}
              <div className="grid grid-cols-2 gap-[14px]">
                {/* Technician */}
                <div className="col-span-2 mb-4">
                  <label className="block text-[12px] font-medium text-[var(--text-2)] mb-[6px]">
                    Technician
                  </label>
                  <select
                    value={techId}
                    onChange={(e) => setTechId(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--border)] rounded-[6px] text-[13px] text-[var(--text-1)] bg-[var(--bg)] outline-none focus:border-[var(--primary)] focus:shadow-[0_0_0_3px_var(--primary-bg)] transition-[border-color,box-shadow] duration-[80ms]"
                  >
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                {/* Date */}
                <div className="mb-4">
                  <label className="block text-[12px] font-medium text-[var(--text-2)] mb-[6px]">
                    Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--border)] rounded-[6px] text-[13px] text-[var(--text-1)] bg-[var(--bg)] outline-none focus:border-[var(--primary)] focus:shadow-[0_0_0_3px_var(--primary-bg)] transition-[border-color,box-shadow] duration-[80ms]"
                  />
                </div>

                {/* Start time */}
                <div className="mb-4">
                  <label className="flex justify-between text-[12px] font-medium text-[var(--text-2)] mb-[6px]">
                    Start time
                    <span className="font-normal text-[var(--text-3)] font-mono text-[11px]">2h fixed</span>
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    step={900}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--border)] rounded-[6px] text-[13px] text-[var(--text-1)] bg-[var(--bg)] outline-none focus:border-[var(--primary)] focus:shadow-[0_0_0_3px_var(--primary-bg)] transition-[border-color,box-shadow] duration-[80ms]"
                  />
                </div>

                {/* Effective window */}
                <div className="col-span-2 mb-4">
                  <label className="block text-[12px] font-medium text-[var(--text-2)] mb-[6px]">
                    Effective window
                  </label>
                  <div className="px-3 py-2 bg-[var(--bg-alt)] border border-[var(--border)] rounded-[6px] font-mono text-[12px] text-[var(--text-1)] tracking-[0.01em]">
                    {windowDisplay}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 mt-6 pt-[18px] border-t border-[var(--border)]">
                <button
                  onClick={onCancel}
                  className="px-[14px] py-2 border border-[var(--border)] rounded-[6px] text-[13px] font-medium bg-[var(--bg)] text-[var(--text-1)] cursor-pointer hover:bg-[var(--bg-alt)] hover:border-[var(--border-strong)] transition-all duration-[80ms]"
                >
                  Cancel
                </button>
                <button
                  onClick={onSubmit}
                  disabled={status === 'submitting'}
                  className="px-[14px] py-2 border border-[var(--primary)] rounded-[6px] text-[13px] font-medium bg-[var(--primary)] text-white cursor-pointer hover:bg-[var(--primary-hover)] hover:border-[var(--primary-hover)] transition-all duration-[80ms] disabled:opacity-60"
                >
                  {status === 'submitting' ? 'Assigning…' : 'Assign job'}
                </button>
              </div>

              {/* Feedback */}
              <div className="mt-[18px]">
                {status === 'conflict' && conflict && (() => {
                  // Find the existing job(s) whose window overlaps with the
                  // requested window — those are the actual blockers we
                  // should describe, not the requested window itself.
                  const reqStart = new Date(conflict.window.startAt).getTime();
                  const reqEnd = new Date(conflict.window.endAt).getTime();
                  const blocking = existingJobs.filter((j) => {
                    const s = new Date(j.startAt).getTime();
                    const e = new Date(j.endAt).getTime();
                    return s < reqEnd && e > reqStart;
                  });
                  return (
                  <div className="border border-[var(--status-conflict)] bg-[var(--status-conflict-bg)] rounded-[8px] px-4 py-[14px]">
                    <div className="flex gap-[10px] items-start">
                      <svg className="w-4 h-4 flex-shrink-0 mt-[1px] text-[var(--status-conflict)]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <circle cx="8" cy="8" r="7" />
                        <path d="M8 4v5M8 11h.01" strokeLinecap="round" />
                      </svg>
                      <div className="flex-1">
                        <div className="text-[13px] font-semibold text-[var(--status-conflict)] mb-[3px]">
                          Slot taken — 409 Conflict
                        </div>
                        <div className="text-[13px] text-[var(--text-1)] leading-[1.55]">
                          {selectedTech?.name} is already booked{' '}
                          {blocking.length > 0
                            ? blocking.map((j, i) => (
                                <span key={j.id}>
                                  {i > 0 ? ', ' : ''}
                                  {utcHM(j.startAt)}–{utcHM(j.endAt)}
                                </span>
                              ))
                            : `${utcHM(conflict.window.startAt)}–${utcHM(conflict.window.endAt)}`}
                          {' '}on {toUtcDateStr(conflict.window.startAt)}.
                          {blocking.length > 0 && (
                            <span className="text-[var(--text-2)]">
                              {' '}Your request was {utcHM(conflict.window.startAt)}–{utcHM(conflict.window.endAt)}.
                            </span>
                          )}
                        </div>

                        {/* Day timeline */}
                        <div className="mt-4 pt-[14px] border-t border-[rgba(220,38,38,0.18)]">
                          <div className="flex justify-between items-baseline mb-[10px]">
                            <span className="text-[11px] uppercase tracking-[0.06em] text-[var(--text-2)] font-semibold">
                              {selectedTech?.name} · {toUtcDateStr(conflict.window.startAt)}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                              {String(DAY_START).padStart(2, '0')}:00 — {String(DAY_END).padStart(2, '0')}:00
                            </span>
                          </div>
                          <DayBar
                            rangeStart={DAY_START}
                            rangeEnd={DAY_END}
                            blocks={[
                              ...existingJobs.map((j) => ({
                                startH: toHourFloat(j.startAt),
                                endH: toHourFloat(j.endAt),
                                label: 'existing job',
                                tone: 'scheduled' as const,
                              })),
                              {
                                startH: toHourFloat(conflict.window.startAt),
                                endH: toHourFloat(conflict.window.endAt),
                                label: 'requested',
                                tone: 'requested' as const,
                              },
                            ]}
                            legend
                            hint="// pick a free slot outside the blue blocks"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })()}

                {status === 'error' && errorBody && (() => {
                  const code = String(errorBody['error'] ?? 'unknown');
                  const entry = ERROR_DISPLAY[code];
                  return (
                    <div className="mt-3 border border-[var(--status-conflict)] bg-[var(--status-conflict-bg)] rounded-[8px] px-4 py-[14px]">
                      <div className="text-[13px] font-semibold text-[var(--status-conflict)] mb-[3px]">
                        {entry?.title ?? `${code} (${errorBody.status})`}
                      </div>
                      <div className="text-[13px] text-[var(--text-1)] leading-[1.55]">
                        {entry
                          ? entry.body(errorBody)
                          : <span className="font-mono text-[12px]">{JSON.stringify(errorBody)}</span>}
                      </div>
                    </div>
                  );
                })()}

                {/* Day-wide schedule overview — what's already booked on the picked date */}
                <div className="mt-8 pt-6 border-t border-[var(--border)]">
                  <div className="flex items-baseline justify-between mb-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--text-2)]">
                        Schedule on {date}
                      </div>
                      <div className="text-[12px] text-[var(--text-3)] mt-[2px]">
                        Every non-cancelled job across all technicians on this date.
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-3)]">
                      {dayJobsStatus === 'loading' && '// loading…'}
                      {dayJobsStatus === 'error' && '// failed to load'}
                      {dayJobsStatus === 'idle' && `${dayJobs.length} job${dayJobs.length === 1 ? '' : 's'}`}
                    </div>
                  </div>

                  {dayJobsStatus === 'idle' && dayJobs.length === 0 && (
                    <div className="border border-dashed border-[var(--border)] rounded-[8px] py-8 text-center text-[13px] text-[var(--text-3)] font-mono">
                      // nothing scheduled on {date}
                    </div>
                  )}

                  {dayJobsStatus === 'idle' && dayJobs.length > 0 && (
                    <DayJobsTable jobs={dayJobs} />
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
