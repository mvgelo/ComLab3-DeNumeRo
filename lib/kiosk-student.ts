import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeLabel, normalizeStudentNumber, isValidLrn } from "@/lib/validation";

export async function resolveKioskStudent(db: SupabaseClient, body: Record<string, string>) {
  const qr = body.personQr?.trim();
  const number = normalizeStudentNumber(body.studentNumber || body.lrn);
  const columns = "id,full_name,role,grade_level,section,strand,status,qr_registered,created_at";
  if (qr) {
    if (!qr.startsWith("STUDENT:")) throw new Error("Invalid student QR. Use manual entry instead.");
    const { data, error } = await db.from("students")
      .select(columns)
      .eq("id", qr.slice(8))
      .eq("qr_registered", true)
      .eq("role", "Student")
      .maybeSingle();
    if (error || !data || data.status !== "Active")
      throw new Error(
        "Your QR code is inactive or deleted and cannot be used for this function. Please ask an administrator/student volunteer to verify.",
      );
    if (normalizeLabel(body.fullName) !== normalizeLabel(data.full_name))
      throw new Error("The name does not match the scanned student.");
    return data;
  }
  if (!isValidLrn(number) || !body.fullName?.trim() || !body.grade?.trim() || !body.section?.trim())
    throw new Error("Manual entry requires an ID/LRN, name, grade, and section.");
  const { data, error } = await db.from("students").select(columns).eq("student_number", number).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.role !== "Student" || !data.qr_registered)
    throw new Error("No registered account matches these details. Ask an administrator to register you.");
  const fields = [
    ["full name", data.full_name, body.fullName],
    ["grade", data.grade_level, body.grade],
    ["section", data.section, body.section],
    ["strand", data.strand, body.strand],
  ];
  const mismatched = fields.filter(([, saved, supplied]) => normalizeLabel(saved) !== normalizeLabel(supplied)).map((
    [label],
  ) => label);
  if (mismatched.length)
    throw new Error("These details do not match the registered account: " + mismatched.join(", ") + ".");
  return data;
}
