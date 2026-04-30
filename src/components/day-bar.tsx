type Tone = 'scheduled' | 'completed' | 'requested';

type Block = {
  startH: number;
  endH: number;
  label: string;
  tone: Tone;
};

type DayBarProps = {
  rangeStart: number;
  rangeEnd: number;
  blocks: Block[];
  nowMarker?: number;
  legend?: boolean;
  hint?: string;
};

function pct(hour: number, rangeStart: number, rangeEnd: number): number {
  return ((hour - rangeStart) / (rangeEnd - rangeStart)) * 100;
}

const BLOCK_STYLES: Record<Tone, { track: string; wrapper?: string }> = {
  scheduled: {
    track: 'bg-[var(--status-scheduled-bg)] text-[var(--status-scheduled)] border border-[var(--status-scheduled)]',
  },
  completed: {
    track: 'bg-[var(--status-completed-bg)] text-[var(--status-completed)] border border-[var(--status-completed)]',
  },
  requested: {
    track: 'bg-[var(--status-conflict)] text-white border-[1.5px] border-[#991B1B] shadow-[0_0_0_2px_var(--status-conflict-bg)]',
  },
};

function hourLabel(h: number): string {
  return `${String(h).padStart(2, '0')}:00`;
}

export function DayBar({
  rangeStart,
  rangeEnd,
  blocks,
  nowMarker,
  legend = false,
  hint,
}: DayBarProps) {
  const ticks = Array.from(
    { length: Math.floor((rangeEnd - rangeStart) / 2) + 1 },
    (_, i) => rangeStart + i * 2,
  );

  // Split mode: when a `requested` block is present alongside `scheduled` /
  // `completed` ones, render in two stacked lanes so an exact-window overlap
  // doesn't visually hide the existing block under the requested block.
  // Top lane = existing (scheduled/completed). Bottom lane = requested.
  const hasRequested = blocks.some((b) => b.tone === 'requested');
  const hasExisting = blocks.some((b) => b.tone === 'scheduled' || b.tone === 'completed');
  const splitMode = hasRequested && hasExisting;
  const trackHeight = splitMode ? 'h-[52px]' : 'h-9';

  return (
    <div
      className="bg-[var(--bg)] border border-[var(--border)] rounded-[6px] px-3 pt-3 pb-[22px]"
    >
      {/* Track */}
      <div
        className={`relative ${trackHeight} rounded-[4px] bg-[var(--bg-alt)]`}
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, transparent 0, transparent calc(10% - 1px), var(--border) calc(10% - 1px), var(--border) 10%)',
        }}
      >
        {blocks.map((b, i) => {
          const left = pct(b.startH, rangeStart, rangeEnd);
          const width = pct(b.endH, rangeStart, rangeEnd) - left;
          const style = BLOCK_STYLES[b.tone];
          // In split mode, existing jobs occupy the top lane and the requested
          // block occupies the bottom lane (with a small gap between).
          const lanePos = splitMode
            ? b.tone === 'requested'
              ? { top: '27px', bottom: '0' }
              : { top: '0', bottom: '27px' }
            : { top: '0', bottom: '0' };
          return (
            <div
              key={i}
              className={`absolute rounded-[3px] px-2 flex items-center overflow-hidden whitespace-nowrap text-[11px] font-medium leading-[1.2] ${style.track}`}
              style={{ left: `${left}%`, width: `${width}%`, ...lanePos }}
              title={`${b.startH}:00 — ${b.endH}:00 · ${b.label}`}
            >
              {b.tone === 'requested' && <span className="mr-1 text-[11px]">⚠</span>}
              {b.label}
            </div>
          );
        })}

        {/* NOW marker */}
        {nowMarker !== undefined && (
          <div
            className="absolute top-[-4px] bottom-[-4px] w-[2px] bg-[var(--text-1)] z-[3]"
            style={{ left: `${pct(nowMarker, rangeStart, rangeEnd)}%` }}
          >
            <span
              className="absolute top-[-14px] left-1/2 -translate-x-1/2 font-mono text-[9px] font-semibold text-[var(--text-1)] tracking-[0.08em] bg-[var(--bg)] px-[3px]"
            >
              NOW
            </span>
          </div>
        )}
      </div>

      {/* Hour axis */}
      <div className="relative mt-[6px] h-[14px] font-mono text-[10px] text-[var(--text-3)]">
        {ticks.map((h) => (
          <span
            key={h}
            className="absolute -translate-x-1/2 top-0"
            style={{ left: `${pct(h, rangeStart, rangeEnd)}%` }}
          >
            {hourLabel(h)}
          </span>
        ))}
      </div>

      {/* Legend */}
      {legend && (
        <div className="mt-3 flex flex-wrap gap-[14px] text-[11px] text-[var(--text-2)]">
          <span>
            <span
              className="inline-block w-[10px] h-[10px] rounded-[2px] align-[-1px] mr-[5px] bg-[var(--status-scheduled-bg)] border border-[var(--status-scheduled)]"
            />
            existing job
          </span>
          <span>
            <span
              className="inline-block w-[10px] h-[10px] rounded-[2px] align-[-1px] mr-[5px] bg-[var(--status-conflict)]"
            />
            your request (rejected)
          </span>
          <span>
            <span
              className="inline-block w-[10px] h-[10px] rounded-[2px] align-[-1px] mr-[5px] bg-[var(--bg-alt)] border border-[var(--border)]"
            />
            available
          </span>
        </div>
      )}

      {/* Hint */}
      {hint && (
        <div className="mt-2 text-[11px] text-[var(--text-3)] font-mono">{hint}</div>
      )}
    </div>
  );
}
