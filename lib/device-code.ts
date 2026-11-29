// Only asset identifiers belong in the device field, never identity or approval data.
export function deviceCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9._-]{0,99}$/.test(code) ? code : null;
}
