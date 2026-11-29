import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const isValidPin = (value: unknown): value is string => typeof value === "string" && /^\d{6}$/.test(value);

export function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

export function pinMatches(pin: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(pin, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Returns the approval code of the administrator whose PIN this is, or null.
export async function findApproverByPin(db: SupabaseClient, pin: string) {
  const { data } = await db.from("profiles").select("approval_code,approval_pin_hash").eq("role", "Admin").not("approval_pin_hash", "is", null);
  const match = (data ?? []).find((row: { approval_pin_hash: string | null }) => pinMatches(pin, row.approval_pin_hash));
  return match ? String((match as { approval_code: string }).approval_code) : null;
}

// True when another administrator already uses this PIN (PINs must be unique so a PIN identifies one admin).
export async function pinInUse(db: SupabaseClient, pin: string, exceptId: string) {
  const { data } = await db.from("profiles").select("id,approval_pin_hash").eq("role", "Admin").not("approval_pin_hash", "is", null).neq("id", exceptId);
  return (data ?? []).some((row: { approval_pin_hash: string | null }) => pinMatches(pin, row.approval_pin_hash));
}
