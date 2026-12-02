import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { findStudentByLrn, resolveKioskStudent, unregisteredDetailsError } from "@/lib/kiosk-student";
import { normalizeStudentNumber } from "@/lib/validation";

// Checks details typed on the kiosk. "registered" means they match a registered student.
// "new" means this Student ID/LRN is not registered yet, so the kiosk offers to register it.
export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  try {
    const db = serviceClient();
    const existing = await findStudentByLrn(db, normalizeStudentNumber(body.studentNumber || body.lrn));
    if (!existing || (existing.role === "Student" && !existing.qr_registered)) {
      const problem = unregisteredDetailsError(body);
      if (problem) throw new Error(problem);
      return NextResponse.json({ ok: true, status: "new" });
    }
    await resolveKioskStudent(db, { ...body, personQr: "", unregistered: "" });
    return NextResponse.json({ ok: true, status: "registered" });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to verify details." }, { status: 400 });
  }
}
