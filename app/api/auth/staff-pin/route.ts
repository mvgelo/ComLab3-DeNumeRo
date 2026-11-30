import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { isValidPin, pinMatches } from "@/lib/approval-pin";
import { serviceClient } from "@/lib/staff";
import { attemptAllowed, startStaffSession } from "@/lib/staff-sign-in";

const WRONG = "The email or PIN is not correct.";

// Administrators sign in with their email address and personal 6-digit sign-in PIN.
export async function POST(request: Request) {
  const { email, pin } = await request.json() as { email?: string; pin?: string };
  const address = (email || "").trim().toLowerCase();
  if (!address || address.length > 254 || !isValidPin(pin)) return fail("Enter your email and 6-digit PIN.", 400);
  const db = serviceClient();
  if (!(await attemptAllowed(db, "staff-pin", "all", 30)) || !(await attemptAllowed(db, "staff-pin-email", address, 5)))
    return fail("Too many attempts. Wait a minute and try again.", 429);
  const { data: staffId } = await db.rpc("staff_id_by_email", { address });
  if (!staffId) return fail(WRONG, 403);
  const { data: profile } = await db.from("profiles").select("role").eq("id", staffId).maybeSingle();
  const { data: codes } = await db.from("staff_login_codes").select("pin_hash").eq("staff_id", staffId).maybeSingle();
  if (profile?.role !== "Admin" || !(await pinMatches(pin, codes?.pin_hash))) return fail(WRONG, 403);
  const problem = await startStaffSession(db, address);
  if (problem) return fail(problem, 500);
  return NextResponse.json({ ok: true, role: profile.role }, { headers: NO_STORE });
}
