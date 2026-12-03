import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { requireStaff } from "@/lib/staff";
import { readPages } from "@/lib/pages";
import { phDay } from "@/lib/school";

const BORROWING_COLUMNS = "id,borrowed_at,returned_at,due_at,contact_phone,contact_email,contact_facebook,student:students(full_name,student_number,grade_level,section,role,course,visitor_kind,visitor_lrn),equipment(id,name,asset_code,status,device_type,model,manufacturer_serial,condition),approver:profiles!borrowing_logs_return_approved_by_fkey(full_name)";

// scope=today is the lightweight overview: today's attendance count, open loans and device totals.
// Without it the full records (every loan, device and subject this staff member may see) are returned.
export async function GET(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { supabase, user, role } = auth;
  const start = new Date(phDay() + "T00:00:00+08:00").toISOString();
  const next = new Date(Date.parse(start) + 86_400_000).toISOString();

  if (new URL(request.url).searchParams.get("scope") === "today") {
    const [attendance, borrowing, available, devices] = await Promise.all([
      supabase.from("attendance_logs")
        .select("id", { count: "exact", head: true })
        .gte("scanned_at", start)
        .lt("scanned_at", next),
      readPages((a, b) => supabase.from("borrowing_logs")
        .select(BORROWING_COLUMNS)
        .is("returned_at", null)
        .order("borrowed_at", { ascending: false })
        .order("id")
        .range(a, b)),
      supabase.from("equipment").select("id", { count: "exact", head: true }).eq("status", "Available"),
      supabase.from("equipment").select("id", { count: "exact", head: true }),
    ]);
    const error = attendance.error || borrowing.error || available.error || devices.error;
    if (error) return NextResponse.json({ error: "Unable to load today’s records." }, { status: 503 });
    return NextResponse.json(
      {
        role,
        attendanceCount: attendance.count || 0,
        borrowing: borrowing.data,
        availableCount: available.count || 0,
        equipmentCount: devices.count || 0,
      },
      { headers: NO_STORE },
    );
  }

  const [attendance, borrowing, equipment, subjects] = await Promise.all([
    supabase.from("attendance_logs").select("id", { count: "exact", head: true }),
    readPages((a, b) => supabase.from("borrowing_logs")
      .select(BORROWING_COLUMNS)
      .order("borrowed_at", { ascending: false })
      .order("id")
      .range(a, b)),
    readPages((a, b) => supabase.from("equipment")
      .select("id,name,asset_code,status,device_type,model,manufacturer_serial,condition,laboratory,created_at")
      .order("asset_code")
      .range(a, b)),
    role === "Teacher"
      ? readPages((a, b) => supabase.from("subjects")
        .select("id,code,name,teacher_assignments!inner(teacher_id)")
        .eq("teacher_assignments.teacher_id", user.id)
        .order("code")
        .order("id")
        .range(a, b))
      : readPages((a, b) => supabase.from("subjects").select("id,code,name").order("code").order("id").range(a, b)),
  ]);
  const error = attendance.error || borrowing.error || equipment.error || subjects.error;
  if (error) return NextResponse.json({ error: "Unable to load records." }, { status: 503 });
  return NextResponse.json(
    {
      role,
      attendanceCount: attendance.count || 0,
      borrowing: borrowing.data,
      equipment: equipment.data,
      subjects: subjects.data,
    },
    { headers: NO_STORE },
  );
}
