import { isValidLrn, isValidName, normalizeLabel } from "@/lib/validation";

export const VISITOR_KINDS = ["Parent", "Student from another school", "Visiting teacher", "Other visitor"] as const;
export const EXTERNAL_STUDENT = VISITOR_KINDS[1];
export type GuestDetails = { fullName: string; organization: string; visitorKind: string; visitorLrn: string; visitorGrade: string; visitorSection: string };

export function guestDetailsError(input: Partial<GuestDetails>): string {
  if (!isValidName(input.fullName || "")) return "Enter your full name using letters.";
  const organization = normalizeLabel(input.organization);
  if (!organization || organization.length > 150) return "Enter a school or organization of up to 150 characters.";
  if (!VISITOR_KINDS.some(kind => kind === input.visitorKind)) return "Choose your visitor role.";
  if (input.visitorKind === EXTERNAL_STUDENT) {
    if (!isValidLrn(input.visitorLrn || "")) return "Enter your 12-digit LRN.";
    const grade = normalizeLabel(input.visitorGrade), section = normalizeLabel(input.visitorSection);
    if (!grade || grade.length > 40 || !section || section.length > 40) return "Enter your grade or year level and your section.";
  }
  return "";
}
