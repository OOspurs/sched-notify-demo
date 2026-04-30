import { utcHM } from '@/lib/time';
import type { ReactNode } from 'react';

export type DayJobRow = {
  id: string;
  startAt: string;
  endAt: string;
  quote: { id: string; title: string; customerName: string | null };
  technician: { id: string; name: string };
  manager: { id: string; name: string };
};

type Props = {
  jobs: DayJobRow[];
  /** Optional per-tech color stripe shown left of the technician name. */
  techColor?: Map<string, string>;
  /** Optional trailing column. Renders to the right of "Assigned by". */
  renderAction?: (job: DayJobRow) => ReactNode;
  /** Override the column template if renderAction is supplied. */
  templateColumns?: string;
};

const BASE_COLS = '140px 140px 1fr 120px';
const COLS_WITH_ACTION = '140px 140px 1fr 120px 88px';

export function DayJobsTable({ jobs, techColor, renderAction, templateColumns }: Props) {
  const cols = templateColumns ?? (renderAction ? COLS_WITH_ACTION : BASE_COLS);
  return (
    <div className="border border-[var(--border)] rounded-[8px] overflow-hidden">
      <div
        className="grid text-[11px] uppercase tracking-[0.06em] font-semibold text-[var(--text-2)] bg-[var(--bg-alt)] px-3 py-[6px] border-b border-[var(--border)]"
        style={{ gridTemplateColumns: cols }}
      >
        <div>Technician</div>
        <div>Window</div>
        <div>Quote · Customer</div>
        <div>Assigned by</div>
        {renderAction && <div className="text-right">Action</div>}
      </div>
      {jobs.map((j, i) => (
        <div
          key={j.id}
          className={`grid gap-2 px-3 py-[10px] text-[13px] items-center ${i < jobs.length - 1 ? 'border-b border-[var(--border)]' : ''}`}
          style={{ gridTemplateColumns: cols }}
        >
          <div className="flex items-center gap-2 truncate">
            {techColor && (
              <span
                className="w-[8px] h-[8px] rounded-full flex-shrink-0"
                style={{ backgroundColor: techColor.get(j.technician.id) ?? 'var(--text-3)' }}
              />
            )}
            <span className="text-[var(--text-1)] font-medium truncate">{j.technician.name}</span>
          </div>
          <div className="font-mono text-[12px] text-[var(--text-2)]">
            {utcHM(j.startAt)} — {utcHM(j.endAt)}
          </div>
          <div className="text-[var(--text-1)] truncate">
            {j.quote.title}
            {j.quote.customerName && (
              <span className="text-[var(--text-3)]"> · {j.quote.customerName}</span>
            )}
          </div>
          <div className="text-[12px] text-[var(--text-2)] truncate">{j.manager.name}</div>
          {renderAction && <div className="text-right">{renderAction(j)}</div>}
        </div>
      ))}
    </div>
  );
}
