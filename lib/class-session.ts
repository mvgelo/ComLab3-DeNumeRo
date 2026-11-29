export type SessionWindow = { started_at: string; ended_at?: string | null; scheduled_end_at?: string | null };
export function isSessionActive(session: SessionWindow, now = Date.now()) {
  return !session.ended_at && Date.parse(session.started_at) <= now && (!session.scheduled_end_at || Date.parse(session.scheduled_end_at) > now);
}
export function sessionSchedule(start: string | undefined, end: string | undefined, now = Date.now()) {
  const starts = start ? Date.parse(start) : now;
  const ends = end ? Date.parse(end) : NaN;
  if (!Number.isFinite(starts) || !Number.isFinite(ends) || ends <= starts || ends <= now) return null;
  // Starting now tolerates the time taken to complete and submit the form.
  if (starts < now - 5 * 60_000) return null;
  return { started_at: new Date(starts).toISOString(), scheduled_end_at: new Date(ends).toISOString() };
}

export function weeklyOccurrences(firstStart: string, until: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) return 0;
  const last = new Date(until);
  if (!Number.isFinite(last.getTime()) || last.toISOString().slice(0, 10) !== until) return 0;
  const firstDay = new Date(firstStart).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const count = Math.floor((last.getTime() - Date.parse(firstDay)) / (7 * 86400_000)) + 1;
  return count >= 2 && count <= 53 ? count : 0;
}
