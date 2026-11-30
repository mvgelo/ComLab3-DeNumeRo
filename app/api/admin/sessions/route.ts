import { sessionSchedule } from "@/lib/class-session";
import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { requireStaff, serviceClient } from "@/lib/staff";
import { normalizeLabel } from "@/lib/validation";
import { readPages, selectedIds, uuidPattern as UUID } from "@/lib/pages";

const SESSION_COLUMNS = "id,teacher_id,grade_level,section,started_at,ended_at,scheduled_end_at,late_after_minutes,repeat_id,subject:subjects(id,code,name),teacher:profiles(full_name)";

// GET: what this staff member can start + their open sessions. With ?sessionId= also the attendance list.
export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { supabase, user, role } = auth;
  const sessionId = new URL(request.url).searchParams.get("sessionId");

  if (sessionId) {
    if (!UUID.test(sessionId)) return NextResponse.json({ error: "Invalid session." }, { status: 400 });
    const { data: session, error } = await supabase.from("class_sessions")
      .select(SESSION_COLUMNS)
      .eq("id", sessionId)
      .maybeSingle();
    if (error || !session) return NextResponse.json({ error: "Session not found." }, { status: 404 });
    const [records, roster] = await Promise.all([
      readPages((a, b) => supabase.from("attendance_logs")
        .select("id,scanned_at,status,student:students(id,full_name,student_number,role,visitor_kind)")
        .eq("session_id", sessionId)
        .order("scanned_at")
        .order("id")
        .range(a, b)),
      session.grade_level
        ? readPages((a, b) => supabase.from("students")
          .select("id,full_name,student_number")
          .eq("role", "Student")
          .eq("status", "Active")
          .eq("grade_level", session.grade_level)
          .eq("section", session.section)
          .order("full_name")
          .order("id")
          .range(a, b))
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (records.error || roster.error)
      return NextResponse.json({ error: "Unable to load class attendance and roster." }, { status: 400 });
    const seen = new Set(
      (records.data ?? []).map((row: { student: unknown }) => (row.student as { id: string } | null)?.id),
    );
    const notYet = (roster.data ?? []).filter((student: { id: string }) => !seen.has(student.id));
    return NextResponse.json(
      { session, records: records.data ?? [], notYet },
      { headers: NO_STORE },
    );
  }

  const refreshed = await serviceClient().rpc("refresh_class_schedule");
  if (refreshed.error) return NextResponse.json({ error: "Unable to load the class timetable." }, { status: 503 });
  if (new URL(request.url).searchParams.get("history") === "true") {
    let query = supabase.from("class_sessions")
      .select(SESSION_COLUMNS)
      .order("started_at", { ascending: false })
      .order("id");
    if (role === "Teacher") query = query.eq("teacher_id", user.id);
    const { data, error } = await readPages((a, b) => query.range(a, b));
    return (
      error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ role, sessions: data })
    );
  }
  const open = supabase.from("class_sessions")
    .select(SESSION_COLUMNS)
    .is("ended_at", null)
    .or(`scheduled_end_at.is.null,scheduled_end_at.gt.${new Date().toISOString()}`)
    .order("started_at", { ascending: true })
    .order("section");
  const [sessions, assignments, subjects, teachers] = await Promise.all([
    role === "Teacher" ? open.eq("teacher_id", user.id) : open,
    role === "Teacher"
      ? readPages((a, b) => supabase.from("teacher_assignments")
        .select("id,grade_level,section,subject:subjects!inner(id,code,name)")
        .eq("teacher_id", user.id)
        .eq("subject.active", true)
        .order("grade_level")
        .order("section")
        .order("id")
        .range(a, b))
      : Promise.resolve({ data: [], error: null }),
    role === "Admin"
      ? supabase.from("subjects").select("id,code,name").eq("active", true).order("code")
      : Promise.resolve({ data: [], error: null }),
    role === "Admin"
      ? supabase.from("profiles").select("id,full_name").or(`role.eq.Teacher,id.eq.${user.id}`).order("full_name")
      : Promise.resolve({ data: [], error: null }),
  ]);
  const error = sessions.error || assignments.error || subjects.error || teachers.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(
    {
      role,
      currentUserId: user.id,
      teachers: teachers.data ?? [],
      sessions: sessions.data ?? [],
      assignments: assignments.data ?? [],
      subjects: subjects.data ?? [],
    },
    { headers: NO_STORE },
  );
}

type Input = {
  id?: string;
  action?: string;
  teacherId?: string;
  subjectId?: string;
  grade?: string;
  section?: string;
  sections?: string[];
  lateAfterMinutes?: string;
  startsAt?: string;
  endsAt?: string;
  weekdays?: string[];
  ids?: string[];
};
type Staff = Exclude<Awaited<ReturnType<typeof requireStaff>>, { error: Response }>;

async function save(auth: Staff, body: Input, target?: string) {
  const grade = body.grade === "ALL" ? "" : normalizeLabel(body.grade);
  const sections = [...new Set((body.sections ?? [body.section]).map(normalizeLabel).filter(Boolean))];
  const late = Number(body.lateAfterMinutes || "15");
  const teacher = auth.role === "Admin" ? body.teacherId || auth.user.id : auth.user.id;
  if (
    !UUID.test(teacher) ||
    !UUID.test(body.subjectId || "") ||
    (body.grade !== "ALL" && (!grade || !sections.length)) ||
    sections.length > 40
  ) {
    return NextResponse.json({ error: "Choose a teacher, subject, and audience." }, { status: 400 });
  }
  if (!Number.isInteger(late) || late < 0 || late > 240)
    return NextResponse.json({ error: "Late-after time must be 0 to 240 minutes." }, { status: 400 });
  const weekdays = [...new Set((body.weekdays ?? []).map(Number))];
  if (weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7))
    return NextResponse.json({ error: "Choose valid weekdays." }, { status: 400 });
  const schedule = target && body.startsAt && body.endsAt && Date.parse(body.endsAt) > Date.parse(body.startsAt)
    ? { started_at: body.startsAt, scheduled_end_at: body.endsAt }
    : sessionSchedule(body.startsAt, body.endsAt);
  if (!schedule || (target && !body.startsAt))
    return NextResponse.json({ error: "Choose a valid start and end time in Philippine time." }, { status: 400 });
  const { data, error } = await auth.supabase.rpc("save_class_schedule", {
    teacher,
    subject: body.subjectId,
    grade,
    sections,
    starts_at: schedule.started_at,
    ends_at: schedule.scheduled_end_at,
    late_minutes: late,
    weekdays,
    target: target ?? null,
  });
  if (error?.code === "23P01") return NextResponse.json({ error: error.message }, { status: 409 });
  if (error?.code === "42501") return NextResponse.json({ error: error.message }, { status: 403 });
  if (error || !data)
    return NextResponse.json({ error: error?.message || "Unable to start the class." }, { status: 400 });
  return NextResponse.json({ ok: true, id: data[0], count: data.length });
}

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  return save(auth, await request.json() as Input);
}

export async function PATCH(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const body = await request.json() as Input;
  if (!body.id || !UUID.test(body.id)) return NextResponse.json({ error: "Choose a session." }, { status: 400 });
  if (body.action === "edit") return save(auth, body, body.id);
  if (body.action !== "end" && body.action !== "stop-repeat")
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { error } = await auth.supabase.rpc("manage_class_sessions", { ids: [body.id], action: body.action });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const ids = selectedIds(await request.json() as Input);
  if (!ids) return NextResponse.json({ error: "Choose sessions to delete." }, { status: 400 });
  const { error } = await auth.supabase.rpc("manage_class_sessions", { ids, action: "delete" });
  return (
    error
      ? NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 })
      : NextResponse.json({ ok: true })
  );
}
