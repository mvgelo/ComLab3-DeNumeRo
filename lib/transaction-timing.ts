// Client-reported research data, not an audit or identity signal.
export function transactionDuration(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const duration = Number(value);
  return Number.isSafeInteger(duration) && duration >= 0 && duration <= 86_400_000 ? duration : null;
}
export function formatDuration(value: number): string {
  return value < 60_000 ? `${(value / 1000).toFixed(1)} seconds` : `${Math.floor(value / 60_000)} min ${((value % 60_000) / 1000).toFixed(1)} sec`;
}
