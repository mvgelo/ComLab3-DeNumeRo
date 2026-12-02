import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { isUnregistered, resolveKioskStudent, unregisteredStudent } from "@/lib/kiosk-student";
import { serviceClient } from "@/lib/staff";

export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  const db = serviceClient();
  let student;
  try {
    // Someone who chose not to register has loans only if they borrowed before; nothing is created here.
    student = isUnregistered(body) && !body.personQr ? await unregisteredStudent(db, body, false) : await resolveKioskStudent(db, body);
    if (!student) return NextResponse.json({ loans: [] }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Verify your student details again to see your loans." }, { status: 403 });
  }
  const { data, error } = await db.from("borrowing_logs")
    .select("due_at,equipment(asset_code,device_type,name)")
    .eq("student_id", student.id).is("returned_at", null).order("due_at");
  if (error) return NextResponse.json({ error: "Unable to load pending loans. Try again." }, { status: 503 });
  return NextResponse.json({ loans: data ?? [] }, { headers: NO_STORE });
}
