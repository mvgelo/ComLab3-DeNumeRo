export function matchesSearch(values: unknown[], query: string) {
  const text = values.filter(value => value !== null && value !== undefined).join(" ").normalize("NFKC").toLocaleLowerCase();
  return query.trim().normalize("NFKC").toLocaleLowerCase().split(/\s+/).every(word => text.includes(word));
}
export function inDateRange(iso: string | null | undefined, from: string, to: string) {
  if (!from && !to) return true;
  if (!iso) return false;
  const day = new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  return (!from || day >= from) && (!to || day <= to);
}
