import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { pinMatches } from "@/lib/approval-pin";

export const QR_PREFIX = "STAFF:";

// The QR every staff member already has (printed copies included): "ADMIN:" plus the code on their profile.
// At the login page it signs them in; at the kiosk it only approves returns when the person is an administrator.
export const APPROVAL_QR_PREFIX = "ADMIN:";
export const isApprovalQr = (value: unknown): value is string =>
  typeof value === "string" && /^ADMIN:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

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

type LoginPin = { staff_id: string; pin_hash: string | null };

async function loginPins(db: SupabaseClient) {
  const { data } = await db.from("staff_login_codes").select("staff_id,pin_hash").not("pin_hash", "is", null);
  return (data ?? []) as LoginPin[];
}

async function matching(pin: string, rows: LoginPin[]) {
  // Every stored PIN is checked, so the time taken does not reveal which row matched.
  const results = await Promise.all(rows.map(row => pinMatches(pin, row.pin_hash)));
  return rows.filter((_, index) => results[index]).map(row => row.staff_id);
}

/** The staff members whose sign-in PIN this is. PINs are meant to be unique, so one entry is expected. */
export async function staffByLoginPin(db: SupabaseClient, pin: string) {
  return matching(pin, await loginPins(db));
}

/** True when another administrator already uses this sign-in PIN. A PIN on its own must identify one person. */
export async function loginPinInUse(db: SupabaseClient, pin: string, exceptId: string) {
  return (await matching(pin, (await loginPins(db)).filter(row => row.staff_id !== exceptId))).length > 0;
}

// The QR secret is stored twice: hashed (used to check a scan) and sealed with AES-256-GCM so an
// administrator can show the same QR again. The sealing key comes from the server-only service key,
// so a copy of the database alone cannot be used to sign in.
const sealingKey = () => createHash("sha256").update("staff-qr-v1:" + (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")).digest();

export function sealToken(token: string): string | null {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealingKey(), iv);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(part => part.toString("base64url")).join(".");
}

/** The original secret, or null when it was never stored, was sealed with another key, or was altered. */
export function openToken(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const [iv, tag, body] = sealed.split(".").map(part => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", sealingKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Creates a new sign-in QR for a staff member. The previous QR stops working immediately. */
export async function issueStaffQr(db: SupabaseClient, staffId: string) {
  const token = newToken();
  const { error } = await db.from("staff_login_codes").upsert(
    { staff_id: staffId, token_hash: hashToken(token), token_enc: sealToken(token), created_at: new Date().toISOString() },
    { onConflict: "staff_id" },
  );
  return error ? null : QR_PREFIX + token;
}
