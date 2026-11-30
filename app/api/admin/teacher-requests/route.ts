import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { requireStaff, requireAdmin } from "@/lib/staff";
import { normalizeLabel } from "@/lib/validation";
import { readPages, uuidPattern } from "@/lib/pages";

export async function GET() {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { data, error } = await readPages((a, b) => auth.supabase.from("teacher_requests")
    .select(
      "id,grade,section,message,status,response,created_at,reviewer_name,reviewed_at,subject:subjects(code,name),teacher:profiles!teacher_requests_teacher_id_fkey(full_name)",
    )
    .order("created_at", { ascending: false })
    .order("id")
    .range(a, b));
  return (
    error
      ? NextResponse.json({ error: error.message }, { status: 400 })
      : NextResponse.json({ role: auth.role, requests: data }, { headers: NO_STORE })
  );
}

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  if (auth.role !== "Teacher") return NextResponse.json({ error: "Teacher access required." }, { status: 403 });
  const body = await request.json() as Record<string, string>;
  const details = body.message?.trim();
  if (!details || details.length > 1000 || (body.subjectId && !uuidPattern.test(body.subjectId))) {
    return NextResponse.json({ error: "Enter a clear request of up to 1,000 characters." }, { status: 400 });
  }
  const { error } = await auth.supabase.rpc("submit_teacher_request", {
    subject: body.subjectId || null,
    request_grade: body.subjectId ? normalizeLabel(body.grade) : "",
    request_section: body.subjectId ? normalizeLabel(body.section) : "",
    details,
  });
  return (
    error
      ? NextResponse.json({ error: error.message }, { status: 400 })
      : NextResponse.json({ ok: true }, { status: 201 })
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await request.json() as Record<string, string>;
  if (
    !uuidPattern.test(body.id || "") ||
    !["Approved", "Declined"].includes(body.decision) ||
    (body.reply?.length ?? 0) > 1000
  ) {
    return NextResponse.json({ error: "Choose a request and a valid response." }, { status: 400 });
  }
  const { error } = await auth.supabase.rpc("review_teacher_request", {
    target: body.id,
    decision: body.decision,
    reply: body.reply || "",
  });
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
