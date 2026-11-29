export function csvCell(value: unknown) {
  const text = String(value ?? "-");
  // Quoting alone does not stop Excel from evaluating formula cells.
  const safe = /^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
