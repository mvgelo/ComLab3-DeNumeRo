import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const isValidPin = (value: unknown): value is string => typeof value === "string" && /^\d{6}$/.test(value);

export function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

const derive = (pin: string, salt: Buffer, length: number) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pin, salt, length, (error, key) => (error ? reject(error) : resolve(key))));

// Async so a burst of PIN attempts never blocks the server's event loop.
export async function pinMatches(pin: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await derive(pin, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

type PinRow = { id: string; approval_code: string; approval_pin_hash: string | null };

async function adminPins(db: SupabaseClient) {
  const { data } = await db.from("profiles").select("id,approval_code,approval_pin_hash").eq("role", "Admin").not("approval_pin_hash", "is", null);
  return (data ?? []) as PinRow[];
}

async function firstMatch(pin: string, rows: PinRow[]) {
  const results = await Promise.all(rows.map(row => pinMatches(pin, row.approval_pin_hash)));
  return rows.find((_, index) => results[index]) ?? null;
}

// Returns the approval code of the administrator whose PIN this is, or null.
export async function findApproverByPin(db: SupabaseClient, pin: string) {
  const match = await firstMatch(pin, await adminPins(db));
  return match ? String(match.approval_code) : null;
}

// True when another administrator already uses this PIN (PINs must be unique so a PIN identifies one admin).
export async function pinInUse(db: SupabaseClient, pin: string, exceptId: string) {
  return Boolean(await firstMatch(pin, (await adminPins(db)).filter(row => row.id !== exceptId)));
}
