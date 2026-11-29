import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { readPages } from "@/lib/pages";

// Public: lists classes a teacher has opened, so the kiosk can offer "now in session".
export async function GET(request: Request) {
  const now = new Date().toISOString();
  const params = new URL(request.url).searchParams;
  const upcoming = params.get("scope") === "upcoming";
  const guest = params.get("scope") === "guest";
  const db = serviceClient();
  const refresh = await db.rpc("refresh_class_schedule");
  if (refresh.error) return NextResponse.json({ error: "Unable to load the timetable." }, { status: 503 });
  const phDay = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const nextDay = new Date(Date.parse(phDay + "T00:00:00+08:00") + 86400000).toISOString();
  let query = db.from("class_sessions")
    .select("id,grade_level,section,started_at,scheduled_end_at,ended_at,late_after_minutes,subject:subjects(id,code,name),teacher:profiles(full_name)")
    .order("started_at", { ascending: upcoming || guest }).order("id");
  query = query.is("ended_at", null).or("scheduled_end_at.is.null,scheduled_end_at.gt." + now);
  query = upcoming || guest ? query.lt("started_at", nextDay) : query.lte("started_at", now);
  if (upcoming) {
    const grade = params.get("grade")?.trim().toUpperCase();
    const section = params.get("section")?.trim().toUpperCase();
    if (!grade || !section || !/^GRADE (7|8|9|10|11|12)$/.test(grade)) return NextResponse.json({ error: "Provide a grade and section." }, { status: 400 });
    query = query.in("grade_level", ["", grade]);
  }
  if (guest) query = query.eq("grade_level", "");
  const { data, error } = await readPages((a,b) => query.range(a,b));

  if (error) return NextResponse.json({ error: "Unable to load class sessions." }, { status: 503 });
  const sessions = (data ?? []).filter(row => !upcoming || !row.grade_level || row.section === params.get("section")?.trim().toUpperCase()).map((row: Record<string, unknown>) => {
    const subject = row.subject as { id: string; code: string; name: string } | null;
    const teacher = row.teacher as { full_name: string } | null;
    return { id: row.id, active: !row.ended_at && String(row.started_at) <= now && (!row.scheduled_end_at || String(row.scheduled_end_at) > now), grade: row.grade_level, section: row.section, startedAt: row.started_at, scheduledEndAt: row.scheduled_end_at, lateAfterMinutes: row.late_after_minutes, subjectId: subject?.id ?? "", subjectCode: subject?.code ?? "", subjectName: subject?.name ?? "", teacherName: teacher?.full_name ?? "" };
  });
  return NextResponse.json({ sessions }, { headers: { "Cache-Control": "no-store" } });
}
