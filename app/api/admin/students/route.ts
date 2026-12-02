import { studentErrors, type StudentInput } from "@/lib/student-validation";
import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff";
import { normalizeEmail, normalizeLabel, normalizePhone, normalizeStudentNumber } from "@/lib/validation";
import { readPages } from "@/lib/pages";

export async function GET() {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  if (auth.role !== "Admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const { data, error } = await readPages((a, b) => auth.supabase.from("students")
    .select("id,student_number,full_name,grade_level,section,strand,phone,email,facebook,status,created_at,registered_at,qr_print_requested_at")
    .eq("role", "Student")
    .eq("qr_registered", true)
    .order("full_name")
    .order("id")
    .range(a, b));
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ students: data ?? [], canEdit: auth.role === "Admin" });
}

export async function PATCH(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  if (auth.role !== "Admin")
    return NextResponse.json({ error: "Only administrators can update student records." }, { status: 403 });
  const body = await request.json() as { records?: (StudentInput & { id: string })[] };
  if (!Array.isArray(body.records) || !body.records.length || body.records.length > 500)
    return NextResponse.json({ error: "Save between 1 and 500 students." }, { status: 400 });
  for (const [index, row] of body.records.entries()) {
    const errors = studentErrors(row);
    if (Object.keys(errors).length)
      return NextResponse.json(
        {
          error: (row.name || "Student " + (index + 1)) + " — " + Object.values(errors).join(" "),
          fieldErrors: errors,
        },
        { status: 400 },
      );
  }
  const records = body.records.map(row => ({
    ...row,
    ...(row.phone !== undefined && { phone: normalizePhone(row.phone) }),
    ...(row.email !== undefined && { email: normalizeEmail(row.email) }),
    ...(row.facebook !== undefined && { facebook: row.facebook.trim() }),
  }));
  const { error } = await auth.supabase.rpc("save_registered_students", { records });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  if (auth.role !== "Admin")
    return NextResponse.json({ error: "Only administrators can delete student records." }, { status: 403 });
  const body = await request.json() as { id?: string };
  if (!body.id) return NextResponse.json({ error: "Select a student to delete." }, { status: 400 });
  const { error } = await auth.supabase.rpc("delete_record_rows", { kind: "students", ids: [body.id] });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  if (auth.role !== "Admin")
    return NextResponse.json({ error: "Only administrators can register students." }, { status: 403 });
  const supabase = auth.supabase;

  const body = await request.json() as StudentInput | { records?: StudentInput[] };
  const isBulk = "records" in body;
  const records: StudentInput[] = isBulk ? body.records ?? [] : [body as StudentInput];
  if (!records?.length || records.length > 500)
    return NextResponse.json({ error: "Upload between 1 and 500 student records." }, { status: 400 });
  const issues = records.flatMap((item, index) => Object.entries(studentErrors(item)).map(([field, message]) => ({
    row: index + 2,
    field,
    message,
  })));
  const seen = new Set<string>();
  records.forEach((item, index) => {
    const id = normalizeStudentNumber(item.studentNumber);
    if (seen.has(id))
      issues.push({
        row: index + 2,
        field: "studentNumber",
        message: "Student ID/LRN " + id + " is duplicated in this upload.",
      });
    seen.add(id);
  });
  if (issues.length)
    return NextResponse.json(
      {
        error: issues.map(issue => (isBulk ? "CSV row " + issue.row + ": " : "") + issue.message).join(" "),
        fieldErrors: Object.fromEntries(issues.map(issue => [issue.field, issue.message])),
        issues,
      },
      { status: 400 },
    );

  const payload = records.map(item => ({
    student_number: normalizeStudentNumber(item.studentNumber),
    full_name: normalizeLabel(item.name),
    role: "Student",
    qr_registered: true,
    course: normalizeLabel(item.section),
    year_level: normalizeLabel(item.grade),
    grade_level: normalizeLabel(item.grade),
    section: normalizeLabel(item.section),
    strand: normalizeLabel(item.strand) || null,
    phone: normalizePhone(item.phone) || null,
    email: normalizeEmail(item.email) || null,
    facebook: item.facebook?.trim() || null,
    status: item.status!,
  }));
  const { data, error } = await supabase.rpc("register_students", { records: payload });

  if (error) {
    const duplicate = error.code === "23505" || error.message.includes("Student ID already");
    const message = duplicate
      ? "This Student ID/LRN is already registered or belongs to another student. Check the Student ID/LRN."
      : error.message;
    return NextResponse.json(
      { error: message, ...(duplicate ? { fieldErrors: { studentNumber: message } } : {}) },
      { status: 400 },
    );
  }
  return NextResponse.json(isBulk ? { records: data } : data?.[0], { status: 201 });
}
