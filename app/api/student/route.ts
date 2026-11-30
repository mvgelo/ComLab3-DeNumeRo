import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code")?.trim();
  // Student numbers are predictable. Only possession of a random registration QR
  // permits autofill; manual entry remains available without revealing records.
  if (!code || !/^STUDENT:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code))
    return NextResponse.json({ error: "Scan your student QR or enter your details manually." }, { status: 400 });
  const { data, error } = await serviceClient()
    .from("students")
    .select("full_name,student_number,role,grade_level,section,strand,status,phone,email,facebook")
    .eq("id", code.slice(8))
    .eq("qr_registered", true)
    .eq("role", "Student")
    .maybeSingle();
  if (error || !data || data.status !== "Active")
    return NextResponse.json(
      {
        error: "Your QR code is invalid and cannot be used for this function. It may be deleted or set to inactive. Please ask an administrator/student volunteer to verify.",
      },
      { status: 404 },
    );
  return NextResponse.json(
    {
      fullName: data.full_name,
      lrn: data.student_number,
      role: data.role,
      grade: data.grade_level,
      section: data.section,
      strand: data.strand,
      phone: data.phone,
      email: data.email,
      facebook: data.facebook,
    },
    { headers: NO_STORE },
  );
}
