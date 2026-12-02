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

/**
 * School year of a date, in Philippine time. A year starts in June, so June 2026 through May 2027
 * is "S.Y. 2026-2027" (the May deactivation still belongs to the year that is ending).
 */
export function schoolYear(value: string | number | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "numeric" }).formatToParts(new Date(value));
  const year = Number(parts.find(part => part.type === "year")?.value);
  const month = Number(parts.find(part => part.type === "month")?.value);
  const start = month >= 6 ? year : year - 1;
  return `S.Y. ${start}-${start + 1}`;
}
