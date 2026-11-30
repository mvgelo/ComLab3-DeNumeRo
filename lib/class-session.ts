export function sessionSchedule(start: string | undefined, end: string | undefined, now = Date.now()) {
  const starts = start ? Date.parse(start) : now;
  const ends = end ? Date.parse(end) : NaN;
  if (!Number.isFinite(starts) || !Number.isFinite(ends) || ends <= starts || ends <= now) return null;
  // Starting now tolerates the time taken to complete and submit the form.
  if (starts < now - 5 * 60_000) return null;
  return { started_at: new Date(starts).toISOString(), scheduled_end_at: new Date(ends).toISOString() };
}
