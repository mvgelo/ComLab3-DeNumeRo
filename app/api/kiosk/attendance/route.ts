import { EXTERNAL_STUDENT, guestDetailsError } from "@/lib/guest";
import { transactionDuration } from "@/lib/transaction-timing";
import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { cleanText, normalizeLabel, normalizeStudentNumber, isValidName } from "@/lib/validation";
import { resolveKioskStudent } from "@/lib/kiosk-student";
import { uuidPattern } from "@/lib/pages";
import { GRADE_PATTERN } from "@/lib/school";
import { fail } from "@/lib/api";

export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  const role = cleanText(body.role);
  const studentNumber = normalizeStudentNumber(body.studentNumber || body.lrn);
  const subjectOnly = body.attendanceMode === "subject" && !body.sessionId && Boolean(body.subjectId);
  if (!body.fullName?.trim() || !role || !body.submissionKey || (role === "Student" && !body.sessionId && !subjectOnly))
    return fail("Complete the required attendance information.");
  if (!["Student", "Teacher", "Parent", "Guest"].includes(role)) return fail("Invalid role.");
  if (!uuidPattern.test(body.submissionKey) || (body.sessionId && !uuidPattern.test(body.sessionId)))
    return fail("Invalid submission. Start again.");
  if (role === "Student" && !studentNumber && !body.personQr?.trim())
    return fail("Scan the student QR code or enter a registered Student ID/LRN.");
  if (!isValidName(body.fullName)) return fail("Enter a name using letters, not numbers.");

  const supabase = serviceClient();
  if (role !== "Student") {
    if (
      role === "Parent" &&
      (
        !isValidName(body.childName || "") ||
          !GRADE_PATTERN.test(normalizeLabel(body.childGrade)) ||
          !body.childSection?.trim()
      )
    ) {
      return fail("Enter your child’s name, grade, and section.");
    }
    const guestError = role === "Guest" ? guestDetailsError(body) : "";
    if (guestError) return fail(guestError);
    const { data, error } = await supabase.rpc("record_visitor_visit", {
      submission: body.submissionKey,
      visitor_role: role,
      visitor_name: normalizeLabel(body.fullName),
      organization: role === "Guest" ? normalizeLabel(body.organization) : "",
      child: role === "Parent" ? normalizeLabel(body.childName) : "",
      child_grade: role === "Parent" ? normalizeLabel(body.childGrade) : "",
      child_section: role === "Parent" ? normalizeLabel(body.childSection) : "",
      selected_session: role === "Guest" ? body.sessionId || null : null,
      guest_kind: role === "Guest" ? body.visitorKind : null,
      guest_lrn: role === "Guest" && body.visitorKind === EXTERNAL_STUDENT ? body.visitorLrn : null,
      guest_grade: role === "Guest" && body.visitorKind === EXTERNAL_STUDENT ? normalizeLabel(body.visitorGrade) : null,
      guest_section: role === "Guest" && body.visitorKind === EXTERNAL_STUDENT ? normalizeLabel(body.visitorSection) : null,
      duration: transactionDuration(body.durationMs),
    });
    if (error) return fail("Unable to record this visit. Check the details and try again.");
    return NextResponse.json({
      ok: true,
      fullName: normalizeLabel(body.fullName),
      status: data?.status,
      recordedAt: data?.recordedAt,
    });
  }

  let student;
  try {
    student = await resolveKioskStudent(supabase, body);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to verify student.");
  }
  const grade = normalizeLabel(student.grade_level || body.grade);
  const section = normalizeLabel(student.section || body.section);

  // The selected class session decides the subject and whether the student is Late.
  let session:
    | {
      id: string;
      subject_id: string;
      started_at: string;
      ended_at: string | null;
      scheduled_end_at: string | null;
      late_after_minutes: number;
      grade_level: string;
      section: string;
    }
    | null = null;
  if (body.sessionId) {
    const found = await supabase.from("class_sessions")
      .select("id,subject_id,started_at,ended_at,scheduled_end_at,late_after_minutes,grade_level,section")
      .eq("id", body.sessionId)
      .maybeSingle();
    if (found.error || !found.data) return fail("That class no longer exists. Refresh and choose another class.", 409);
    session = found.data;
    if (
      session.grade_level &&
      (normalizeLabel(session.grade_level) !== grade || normalizeLabel(session.section) !== section)
    ) return fail("This class session is for a different section.", 403);
  }
  const subjectResult = await supabase.from("subjects")
    .select("id")
    .eq("id", session?.subject_id || body.subjectId)
    .eq("active", true)
    .maybeSingle();
  const subject = subjectResult.data;
  if (!subject) return fail("Select a valid class/subject.");

  const status = session && Date.now() > Date.parse(session.started_at) + session.late_after_minutes * 60_000
    ? "Late"
    : "Present";
  const { data: recorded, error } = await supabase.from("attendance_logs")
    .insert({
      student_id: student.id,
      scanned_by: null,
      status,
      session_id: session?.id || null,
      subject_id: subject.id,
      class_grade_level: grade,
      class_section: section,
      submission_key: body.submissionKey,
      duration_ms: transactionDuration(body.durationMs),
    })
    .select("scanned_at")
    .single();
  if (error?.code === "23505")
    return fail("Attendance has already been recorded for this student and subject today.", 409, { duplicate: true });
  // Messages raised by our own database rules (P0001) are written for people; anything else stays private.
  if (error)
    return (
      error.code === "P0001" ? fail(error.message, 409) : fail("Unable to record attendance. Please try again.", 503)
    );
  return NextResponse.json({
    ok: true,
    message: "Attendance Recorded Successfully.",
    status,
    fullName: student.full_name,
    recordedAt: recorded?.scanned_at,
  });
}
