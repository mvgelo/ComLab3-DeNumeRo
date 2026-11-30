// Shared school constants so every form and API agrees on the same values.
export const GRADES = [7, 8, 9, 10, 11, 12].map(grade => `GRADE ${grade}`);
export const GRADE_PATTERN = /^GRADE (7|8|9|10|11|12)$/;
/** Longest loan period the kiosk accepts, in days from today (Philippine time). */
export const MAX_LOAN_DAYS = 30;

/** Today's date in Philippine time as YYYY-MM-DD. */
export const phDay = (offsetDays = 0, now = Date.now()) =>
  new Date(now + offsetDays * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/** Start of a Philippine-time day (YYYY-MM-DD, default today) as an ISO instant. */
export const phDayStart = (day = phDay()) => new Date(`${day}T00:00:00+08:00`).toISOString();

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-31 and 2026-13-45). */
export function isIsoDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
