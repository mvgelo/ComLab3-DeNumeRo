import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const QR_PREFIX = "STAFF:";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export const isStaffQr = (value: unknown): value is string =>
  typeof value === "string" && /^STAFF:[A-Za-z0-9_-]{43}$/.test(value);
export const isSimplePin = (pin: string) =>
  /^(\d)\1{5}$/.test(pin) || "0123456789012".includes(pin) || "9876543210987".includes(pin);

/** Counts one attempt in a shared one-minute bucket. False when the limit is used up or cannot be checked. */
export async function attemptAllowed(db: SupabaseClient, scope: string, identity: string, maximum: number) {
  const bucket = createHash("sha256").update(`${scope}:${identity}`).digest("hex");
  const { data, error } = await db.rpc("consume_request_limit", { bucket, maximum });
  return !error && data === true;
}

/**
 * Opens a normal Supabase session for a staff member who has already proven who they are
 * (QR secret or email + PIN). Returns an error message, or null when the session cookies are set.
 */
export async function startStaffSession(db: SupabaseClient, email: string) {
  const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return "Unable to start your session. Try again.";
  const supabase = await createClient();
  const { error: sessionError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  return sessionError ? "Unable to start your session. Try again." : null;
}
