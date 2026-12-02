// Shared kiosk types.
export type Step =
  | "idle"
  | "manual"
  | "visitor"
  | "guest"
  | "choose"
  | "attendance"
  | "borrow"
  | "pending"
  | "return"
  | "register"
  | "registered"
  | "done"
  | "notfound";
export type ScanTarget = "person" | "device" | "approval" | null;
export type StudentInfo = {
  fullName: string;
  lrn: string;
  role: string;
  grade: string;
  section: string;
  strand: string;
  phone: string;
  email: string;
  facebook: string;
  /** True when the person chose not to register: the visit is logged but nothing is saved to Registered students. */
  unregistered?: boolean;
};
export type RegisteredStudent = { id: string; info: StudentInfo };
export type Subject = { id: string; code: string; name: string };
export type Contact = { phone: string; email: string; facebook: string };
export type DoneInfo = { title: string; details: string };
export type VisitorInput = {
  role: "Teacher" | "Parent";
  fullName: string;
  childName: string;
  childGrade: string;
  childSection: string;
};
export type DeviceTile = { assetCode: string; name: string; type: string };
export type PendingLoan = {
  due_at: string | null;
  equipment: { asset_code: string; device_type: string | null; name: string } | null;
};
export type LiveSession = {
  active?: boolean;
  id: string;
  grade: string;
  section: string;
  startedAt: string;
  scheduledEndAt: string | null;
  lateAfterMinutes: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string;
};
