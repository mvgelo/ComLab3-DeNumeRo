import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/staff";
import { fail, NO_STORE } from "@/lib/api";

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id, type } = await request.json();
  if (!["attendance", "borrowing", "return"].includes(type) || !id) return fail("Choose a timing record.");
  const { error } = await auth.supabase.rpc("delete_transaction_time", { target: id, transaction_type: type });
  return error ? fail(error.message) : NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const type = new URL(request.url).searchParams.get("type") || "attendance";
  if (!["attendance", "borrowing", "return"].includes(type))
    return fail("Choose a transaction type.");
  const duration = type === "attendance"
    ? "duration_ms"
    : type === "borrowing" ? "borrow_duration_ms" : "return_duration_ms";
  const timestamp = type === "attendance" ? "scanned_at" : type === "borrowing" ? "borrowed_at" : "returned_at";
  const records = [];
  for (let page = 0; ; page++) {
    const { data, error } = await auth.supabase.from(type === "attendance" ? "attendance_logs" : "borrowing_logs")
      .select("id,measured:" + duration + ",recorded:" + timestamp)
      .not(duration, "is", null)
      .order(timestamp, { ascending: false })
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) return fail(error.message);
    records.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return NextResponse.json({ records }, { headers: NO_STORE });
}
