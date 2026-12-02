import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeLabel, normalizeStudentNumber, isValidLrn, isValidName, needsStrand } from "@/lib/validation";
import { GRADE_PATTERN } from "@/lib/school";

const COLUMNS = "id,full_name,role,grade_level,section,strand,status,qr_registered,created_at";
const TAKEN = "This Student ID/LRN is already registered. Scan your QR code or enter your details exactly as registered.";

/** True when the person said "No" to registering: the visit is logged but nothing is added to Registered students. */
export const isUnregistered = (body: Record<string, string>) => body.unregistered === "true";

/** Checks the details typed on the kiosk by someone who is not registered. Returns an error message or "". */
export function unregisteredDetailsError(body: Record<string, string>) {
  if (!isValidLrn(normalizeStudentNumber(body.studentNumber || body.lrn))) return "Enter your 12-digit Student ID/LRN.";
  if (!isValidName(body.fullName || "")) return "Enter your full name using letters, not numbers.";
  if (!GRADE_PATTERN.test(normalizeLabel(body.grade)) || !body.section?.trim()) return "Choose your grade level and section.";
  if (needsStrand(body.grade) && !body.strand?.trim()) return "Choose your strand for Grade 11 or Grade 12.";
  return "";
}

/** The student row for an LRN, whether or not it is registered. */
export async function findStudentByLrn(db: SupabaseClient, lrn: string) {
  const { data, error } = await db.from("students").select(COLUMNS).eq("student_number", lrn).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * The row that keeps the logs of a student who chose not to register. It is a normal students row with
 * qr_registered = false, so it never appears under Registered students and cannot sign in with a QR.
 * Returns null when there is no such row and `create` is false.
 */
export async function unregisteredStudent(db: SupabaseClient, body: Record<string, string>, create: boolean) {
  const problem = unregisteredDetailsError(body);
  if (problem) throw new Error(problem);
  const number = normalizeStudentNumber(body.studentNumber || body.lrn);
  const details = {
    full_name: normalizeLabel(body.fullName),
    grade_level: normalizeLabel(body.grade),
    year_level: normalizeLabel(body.grade),
    section: normalizeLabel(body.section),
    course: normalizeLabel(body.section),
    strand: normalizeLabel(body.strand) || null,
  };
  const existing = await findStudentByLrn(db, number);
  if (existing) {
    // An LRN that belongs to a registered account can never be used to skip registration checks.
    if (existing.qr_registered || existing.role !== "Student") throw new Error(TAKEN);
    if (!create) return existing;
    const { data, error } = await db.from("students").update(details).eq("id", existing.id).select(COLUMNS).single();
    if (error) throw new Error("Unable to record your visit. Please try again.");
    return data;
  }
  if (!create) return null;
  const { data, error } = await db.from("students")
    .insert({ student_number: number, role: "Student", qr_registered: false, status: "Active", ...details })
    .select(COLUMNS).single();
  if (error?.code === "23505") {
    // Another kiosk request created the same row a moment ago.
    const again = await findStudentByLrn(db, number);
    if (again && !again.qr_registered && again.role === "Student") return again;
    throw new Error(TAKEN);
  }
  if (error) throw new Error("Unable to record your visit. Please try again.");
  return data;
}

export async function resolveKioskStudent(db: SupabaseClient, body: Record<string, string>) {
  const qr = body.personQr?.trim();
  const number = normalizeStudentNumber(body.studentNumber || body.lrn);
  const columns = COLUMNS;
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
  if (isUnregistered(body)) {
    const row = await unregisteredStudent(db, body, true);
    if (!row) throw new Error("Unable to record your visit. Please try again.");
    return row;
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
