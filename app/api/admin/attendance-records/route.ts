import { NextResponse } from "next/server";
import { VISITOR_KINDS } from "@/lib/guest";
import { uuidPattern } from "@/lib/pages";
import { requireStaff } from "@/lib/staff";
import { isIsoDay } from "@/lib/school";
import { fail, NO_STORE } from "@/lib/api";

export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const params = new URL(request.url).searchParams;
  const audience = params.get("audience") || "all";
  const subject = params.get("subject") || "";
  const role = params.get("role") || "";
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  if (
    !["all", "students", "visitors"].includes(audience) ||
    (subject && !uuidPattern.test(subject)) ||
    (role && !["Student", "Parent", "Teacher", "Guest", ...VISITOR_KINDS].includes(role)) ||
    (from && !isIsoDay(from)) ||
    (to && !isIsoDay(to))
  ) {
    return fail("Choose valid attendance filters.");
  }
  const integer = (key: string, fallback: number, max: number) => {
    const value = Number.parseInt(params.get(key) || "", 10);
    return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;
  };
  const { data, error } = await auth.supabase.rpc("page_attendance_records", {
    audience,
    search_text: (params.get("q") || "").trim().slice(0, 120),
    role_filter: role,
    subject_filter: subject || null,
    from_day: from || null,
    to_day: to || null,
    start_row: integer("offset", 0, 10_000_000),
    page_size: integer("limit", 5, 250),
  });
  return (
    error
      ? fail("Unable to load attendance.")
      : NextResponse.json(data, { headers: NO_STORE })
  );
}
