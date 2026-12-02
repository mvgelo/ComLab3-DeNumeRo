import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { studentErrors } from "@/lib/student-validation";
import { normalizeEmail, normalizeLabel, normalizePhone, normalizeStudentNumber } from "@/lib/validation";

// A student who is new to the system registers themselves at the kiosk and gets their QR code.
export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  const input = {
    studentNumber: normalizeStudentNumber(body.studentNumber || body.lrn),
    name: body.fullName,
    grade: body.grade,
    section: body.section,
    strand: body.strand,
    phone: body.phone,
    email: body.email,
    facebook: body.facebook,
    status: "Active",
  };
  const errors = studentErrors(input);
  const message = Object.values(errors).join(" ");
  if (message) return fail(message, 400, { fieldErrors: errors });
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  const facebook = input.facebook?.trim() || "";
  if ([phone, email, facebook].filter(Boolean).length < 2)
    return fail("Add at least two ways to reach you: phone, email or Facebook.");

  const { data, error } = await serviceClient().rpc("kiosk_register_student", {
    item: {
      student_number: input.studentNumber,
      full_name: normalizeLabel(input.name),
      grade_level: normalizeLabel(input.grade),
      section: normalizeLabel(input.section),
      strand: normalizeLabel(input.strand),
      phone,
      email,
      facebook,
    },
  });
  if (error) {
    if (error.code === "23505") return fail("This Student ID/LRN is already registered. Scan your QR code or ask an administrator.", 409);
    // Messages from our own database rules (P0001) are written for people; anything else stays private.
    return error.code === "P0001" ? fail(error.message, 409) : fail("Unable to register you right now. Please try again.", 503);
  }
  return NextResponse.json({
    id: data.id,
    fullName: data.full_name,
    lrn: input.studentNumber,
    grade: data.grade_level,
    section: data.section,
    strand: data.strand || "",
    phone,
    email,
    facebook,
  }, { status: 201, headers: NO_STORE });
}
