// All times in this app are stored UTC (DB + API). Helpers operate in UTC
// so display/positioning matches what users typed in form inputs.

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** ISO string → "HH:MM" in UTC. */
export function utcHM(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** ISO string → fractional hour for time-bar positioning (UTC). */
export function toHourFloat(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
}

/** ISO string → "YYYY-MM-DD" in UTC. */
export function toUtcDateStr(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" from numeric parts. monthIdx0 is 0-based. */
export function ymd(year: number, monthIdx0: number, day: number): string {
  return `${year}-${pad(monthIdx0 + 1)}-${pad(day)}`;
}

/** "HH:MM" + h hours → "HH:MM" (no overflow handling; assume + within day). */
export function addHours(timeStr: string, h: number): string {
  const parts = timeStr.split(':').map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  return `${pad(hh + h)}:${pad(mm)}`;
}

/** Today's UTC date as "YYYY-MM-DD". */
export function todayUtc(): string {
  const d = new Date();
  return ymd(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
