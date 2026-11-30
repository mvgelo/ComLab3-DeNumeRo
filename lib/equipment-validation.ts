import { normalizeLabel } from "@/lib/validation";
export const EQUIPMENT_TYPES = ["Laptop", "Tablet", "Calculator", "Other"];
export const BATCH_EXAMPLES: Record<string, string> = { LAPTOP: "CL1", TABLET: "TAB1", CALCULATOR: "CLC1", OTHER: "DEV1" };
export function equipmentAsset(batch: string, number: string) {
  return /^[A-Z][A-Z0-9]*$/.test(normalizeLabel(batch)) && /^(?!00)\d{2}$/.test(number) ? `${normalizeLabel(batch)}-${number}` : "";
}
export type EquipmentInput = { type?: string; model?: string; serial?: string; laboratory?: string; condition?: string; status?: string };
export function equipmentErrors(item: EquipmentInput) {
  const errors: Record<string, string> = {};
  if (!EQUIPMENT_TYPES.some(type => type.toUpperCase() === normalizeLabel(item.type))) errors.type = "Choose Laptop, Tablet, Calculator, or Other.";
  if (!/^[A-Z][A-Z0-9]*$/.test(normalizeLabel(item.model))) errors.model = "Use a batch code such as CL1, TAB1, or CLC1 (letters and numbers only).";
  if (!/^(?!00)\d{2}$/.test(item.serial || "")) errors.serial = "Use a two-digit device number from 01 to 99.";
  if (!/^CL\d+$/.test(normalizeLabel(item.laboratory))) errors.laboratory = "Use a laboratory code such as CL3.";
  if (!["Good", "Fair", "Needs repair"].includes(item.condition || "")) errors.condition = "Choose a condition.";
  if (!["Available", "Maintenance", "Borrowed"].includes(item.status || "")) errors.status = "Choose a status.";
  return errors;
}
