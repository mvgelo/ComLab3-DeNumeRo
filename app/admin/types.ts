// Shared admin dashboard types and helpers.
export type Subject = { id: string; code: string; name: string } | null;
export type Attendance = {
  id: string;
  child_name?: string | null;
  scanned_at: string;
  status: string;
  class_grade_level: string;
  class_section: string;
  subject: Subject;
  student:
    | {
      full_name: string;
      student_number: string;
      role: string;
      grade_level: string;
      section: string;
      strand: string;
      course?: string;
      visitor_kind?: string | null;
      visitor_lrn?: string | null;
    }
    | null;
};
export type Equipment = {
  created_at?: string;
  id: string;
  name: string;
  asset_code: string;
  status: string;
  device_type: string;
  model: string;
  manufacturer_serial: string;
  condition: string;
  laboratory: string;
};
export type Borrowing = {
  id: string;
  borrowed_at: string;
  returned_at: string | null;
  due_at: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  contact_facebook: string | null;
  student:
    | {
      full_name: string;
      student_number: string;
      grade_level: string;
      section: string;
      role?: string;
      course?: string;
      visitor_kind?: string | null;
      visitor_lrn?: string | null;
    }
    | null;
  equipment: Equipment | null;
  approver: { full_name: string } | null;
};
export type View = "attendance" | "active" | "available" | "inventory";
export const formatPhTime = (value: string) => new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "medium",
}).format(new Date(value));

/** Compact timestamp for on-screen tables (no seconds; year only when it is not the current year). CSV exports keep formatPhTime. */
export const formatPhShort = (value: string) => {
  const date = new Date(value);
  const yearOf = (d: Date) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", year: "numeric" }).format(d);
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    ...(yearOf(date) === yearOf(new Date()) ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};
