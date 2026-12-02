import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { isValidPin, pinMatches } from "@/lib/approval-pin";
import { serviceClient } from "@/lib/staff";
import { attemptAllowed, staffByLoginPin, startStaffSession } from "@/lib/staff-sign-in";

const WRONG = "The PIN is not correct.";
const TOO_MANY = "Too many attempts. Wait a minute and try again.";

// Administrators sign in with their personal 6-digit sign-in PIN alone. Every PIN is unique to one administrator,
// so the PIN identifies who is signing in. An email is still accepted for accounts that were set up with one.
export async function POST(request: Request) {
  const { email, pin } = await request.json() as { email?: string; pin?: string };
  if (!isValidPin(pin)) return fail("Enter your 6-digit PIN.", 400);
  const db = serviceClient();
  const address = (email || "").trim().toLowerCase();

  let staffId: string | null = null;
  if (address) {
    if (address.length > 254) return fail("Enter your 6-digit PIN.", 400);
    if (!(await attemptAllowed(db, "staff-pin", "all", 30)) || !(await attemptAllowed(db, "staff-pin-email", address, 5))) return fail(TOO_MANY, 429);
    const { data: id } = await db.rpc("staff_id_by_email", { address });
    const { data: codes } = id ? await db.from("staff_login_codes").select("pin_hash").eq("staff_id", id).maybeSingle() : { data: null };
    if (id && await pinMatches(pin, codes?.pin_hash)) staffId = id as string;
  } else {
    // Without an email there is nothing to throttle a single account by, so the limits are tight and shared.
    const header = process.env.RATE_LIMIT_IP_HEADER;
    const identity = header ? request.headers.get(header)?.split(",")[0].trim() || "shared" : "shared";
    if (!(await attemptAllowed(db, "staff-pin-only", "all", 10)) || !(await attemptAllowed(db, "staff-pin-only-ip", identity, 5))) return fail(TOO_MANY, 429);
    const matches = await staffByLoginPin(db, pin);
    if (matches.length > 1) return fail("This PIN is shared with another account and cannot sign you in. Sign in with your password, then choose a new PIN under My account.", 403);
    staffId = matches[0] ?? null;
  }
  if (!staffId) return fail(WRONG, 403);

  const { data: profile } = await db.from("profiles").select("role").eq("id", staffId).maybeSingle();
  if (profile?.role !== "Admin") return fail(WRONG, 403);
  const { data: user } = await db.auth.admin.getUserById(staffId);
  const login = user?.user?.email;
  if (!login) return fail(WRONG, 403);
  const problem = await startStaffSession(db, login);
  if (problem) return fail(problem, 500);
  return NextResponse.json({ ok: true, role: profile.role }, { headers: NO_STORE });
}
