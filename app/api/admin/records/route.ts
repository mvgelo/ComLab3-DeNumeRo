import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readPages } from "@/lib/pages";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role,full_name").eq("id", user.id).maybeSingle();
  if (!profile || !["Admin", "Teacher"].includes(profile.role)) return NextResponse.json({ error: "Staff access required" }, { status: 403 });
  const today = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Manila"});
  const start = new Date(today + "T00:00:00+08:00").toISOString();
  const next = new Date(Date.parse(start) + 86400000).toISOString();
  const todayOnly = new URL(request.url).searchParams.get("scope") === "today";
  const attendanceQuery = supabase.from("attendance_logs").select("id",{count:"exact",head:true});
  const [attendance, borrowing, equipment, subjects] = await Promise.all([
    todayOnly ? attendanceQuery.gte("scanned_at", start).lt("scanned_at",next) : attendanceQuery,
    readPages((a,b) => supabase.from("borrowing_logs").select("id,borrowed_at,returned_at,due_at,contact_phone,contact_email,contact_facebook,student:students(full_name,student_number,grade_level,section,role,course),equipment(id,name,asset_code,status,device_type,model,manufacturer_serial,condition),approver:profiles!borrowing_logs_return_approved_by_fkey(full_name)").order("borrowed_at", { ascending: false }).order("id").range(a,b)),
    readPages((a,b) => supabase.from("equipment").select("id,name,asset_code,status,device_type,model,manufacturer_serial,condition,laboratory,created_at").order("asset_code").range(a,b)),
    todayOnly ? Promise.resolve({data:[],error:null}) : profile.role === "Teacher"
      ? readPages((a,b) => supabase.from("subjects").select("id,code,name,teacher_assignments!inner(teacher_id)").eq("teacher_assignments.teacher_id",user.id).order("code").order("id").range(a,b))
      : readPages((a,b) => supabase.from("subjects").select("id,code,name").order("code").order("id").range(a,b)),
  ]);
  const error = attendance.error || borrowing.error || equipment.error || subjects.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ role: profile.role, staffName: profile.full_name, attendanceCount: attendance.count || 0, borrowing: borrowing.data, equipment: equipment.data, subjects: subjects.data });
}
