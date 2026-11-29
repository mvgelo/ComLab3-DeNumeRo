export const cleanText = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ");

export const normalizeLabel = (value: unknown) => cleanText(value).toUpperCase();

export const normalizeEmail = (value: unknown) => cleanText(value).toLowerCase();

export const normalizePhone = (value: unknown) => {
  const digits = cleanText(value).replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `+${digits}`;
  if (digits.startsWith("09") && digits.length === 11) return `+63${digits.slice(1)}`;
  return cleanText(value);
};

export const isValidEmail = (value: string) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const isValidPhPhone = (value: string) => !value || /^\+639\d{9}$/.test(normalizePhone(value));

export const normalizeStudentNumber = (value: unknown) => cleanText(value).toUpperCase();

export const isValidName = (value: string) => /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(cleanText(value));
export const isValidLrn = (value: string) => /^\d{12}$/.test(value.trim());
export const needsStrand = (grade: string) => ["GRADE 11", "GRADE 12"].includes(normalizeLabel(grade));
export function isFacebookLink(value: string) {
  if (!value.trim()) return true;
  try { const url = new URL(value); return url.protocol === "https:" && ["facebook.com", "www.facebook.com", "m.facebook.com"].includes(url.hostname.toLowerCase()) && url.pathname.length > 1 && !url.username && !url.password; } catch { return false; }
}
