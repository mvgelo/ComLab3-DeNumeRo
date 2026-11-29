type RangeResult<T> = { data: T[] | null; error: { message: string } | null };

/** Fetch complete directory data across the database's row cap. Callers use a stable sort. */
export async function readPages<T>(range: (from: number, to: number) => PromiseLike<RangeResult<T>>) {
  const pageSize = 250;
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const result = await range(offset, offset + pageSize - 1);
    if (result.error) return { data: null, error: result.error };
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return { data: rows, error: null };
  }
}

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function selectedIds(body: { ids?: string[]; id?: string }) {
  const ids = body.ids ?? (body.id ? [body.id] : []);
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every(id => uuidPattern.test(id))) return null;
  return [...new Set(ids)];
}
