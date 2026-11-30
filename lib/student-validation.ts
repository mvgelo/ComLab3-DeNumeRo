import {
  isValidEmail,
  isValidPhPhone,
  normalizeEmail,
  normalizePhone,
  normalizeLabel,
  isValidName,
  isValidLrn,
  isFacebookLink,
  needsStrand,
} from "@/lib/validation";
import { GRADE_PATTERN } from "@/lib/school";

export type StudentInput = {
  studentNumber?: string;
  name?: string;
  section?: string;
  grade?: string;
  strand?: string;
  phone?: string;
  email?: string;
  facebook?: string;
  status?: string;
};

export function studentErrors(item: StudentInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!isValidLrn(item.studentNumber || ""))
    errors.studentNumber = "LRN must contain exactly 12 digits, for example 123456789012.";
  if (!isValidName(item.name || ""))
    errors.name = "Enter a valid full name using letters, spaces, hyphens, or apostrophes. Numbers are not allowed.";
  if (!GRADE_PATTERN.test(normalizeLabel(item.grade)))
    errors.grade = "Choose a grade from Grade 7 to Grade 12.";
  if (!item.section?.trim()) errors.section = "Choose the student's section.";
  if (!["Active", "Inactive"].includes(item.status || "")) errors.status = "Choose Active or Inactive.";
  if (!isValidEmail(normalizeEmail(item.email))) errors.email = "Enter a valid email, for example juan@example.com.";
  if (!isValidPhPhone(normalizePhone(item.phone)))
    errors.phone = "Enter an 11-digit mobile number starting with 09, or +639 followed by 9 digits.";
  if (needsStrand(item.grade || "") && !item.strand?.trim())
    errors.strand = "Choose a strand for Grade 11 or Grade 12.";
  if (!isFacebookLink(item.facebook || ""))
    errors.facebook = "Enter a Facebook profile link, for example https://www.facebook.com/juan.delacruz.";
  return errors;
}
