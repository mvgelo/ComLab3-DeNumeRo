import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { readPages } from "@/lib/pages";
import { GRADE_PATTERN, phDayStart } from "@/lib/school";

const SESSION_COLUMNS =
  "id,grade_level,section,started_at,scheduled_end_at,ended_at,late_after_minutes,subject:subjects(id,code,name),teacher:profiles(full_name)";

// Public: lists classes a teacher has opened, so the kiosk can offer "now in session".
//   (no scope)       classes running right now
//   scope=upcoming   today's classes for one grade and section (grade and section required)
//   scope=guest      today's classes open to everyone
export async function GET(request: Request) {
  const now = new Date().toISOString();
  const params = new URL(request.url).searchParams;
  const upcoming = params.get("scope") === "upcoming";
  const guest = params.get("scope") === "guest";
  const grade = params.get("grade")?.trim().toUpperCase();
  const section = params.get("section")?.trim().toUpperCase();

  const db = serviceClient();
  const refresh = await db.rpc("refresh_class_schedule");
  if (refresh.error) return fail("Unable to load the timetable.", 503);

  const nextDay = new Date(Date.parse(phDayStart()) + 86_400_000).toISOString();
  let query = db.from("class_sessions")
    .select(SESSION_COLUMNS)
    .order("started_at", { ascending: upcoming || guest })
    .order("id")
    .is("ended_at", null)
    .or("scheduled_end_at.is.null,scheduled_end_at.gt." + now);
  query = upcoming || guest ? query.lt("started_at", nextDay) : query.lte("started_at", now);
  if (upcoming) {
    if (!grade || !section || !GRADE_PATTERN.test(grade)) return fail("Provide a grade and section.");
    query = query.in("grade_level", ["", grade]);
  }
  if (guest) query = query.eq("grade_level", "");

  const { data, error } = await readPages((from, to) => query.range(from, to));
  if (error) return fail("Unable to load class sessions.", 503);

  const sessions = (data ?? []).filter(row => !upcoming || !row.grade_level || row.section === section).map((row: Record<string, unknown>) => {
    const subject = row.subject as { id: string; code: string; name: string } | null;
    const teacher = row.teacher as { full_name: string } | null;
    return {
      id: row.id,
      active: !row.ended_at && String(row.started_at) <= now && (!row.scheduled_end_at || String(row.scheduled_end_at) > now),
      grade: row.grade_level,
      section: row.section,
      startedAt: row.started_at,
      scheduledEndAt: row.scheduled_end_at,
      lateAfterMinutes: row.late_after_minutes,
      subjectId: subject?.id ?? "",
      subjectCode: subject?.code ?? "",
      subjectName: subject?.name ?? "",
      teacherName: teacher?.full_name ?? "",
    };
  });
  return NextResponse.json({ sessions }, { headers: NO_STORE });
}
