import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { QR_PREFIX, attemptAllowed, hashToken, isStaffQr, startStaffSession } from "@/lib/staff-sign-in";

// Sign in by scanning a staff QR code. The QR holds a random secret; only its hash is stored.
export async function POST(request: Request) {
  const { code } = await request.json() as { code?: string };
  if (!isStaffQr(code)) return fail("That is not a staff sign-in QR code.", 400);
  const db = serviceClient();
  if (!(await attemptAllowed(db, "staff-qr", "all", 20))) return fail("Too many attempts. Wait a minute and try again.", 429);
  const { data: found } = await db.from("staff_login_codes").select("staff_id").eq("token_hash", hashToken(code.slice(QR_PREFIX.length))).maybeSingle();
  if (!found) return fail("This QR code is not valid any more. Ask for a new one.", 403);
  const { data: profile } = await db.from("profiles").select("role").eq("id", found.staff_id).maybeSingle();
  if (profile?.role !== "Admin" && profile?.role !== "Teacher") return fail("This account does not have staff access.", 403);
  const { data: account } = await db.auth.admin.getUserById(found.staff_id);
  if (!account.user?.email) return fail("This account has no email address.", 403);
  const problem = await startStaffSession(db, account.user.email);
  if (problem) return fail(problem, 500);
  return NextResponse.json({ ok: true, role: profile.role }, { headers: NO_STORE });
}
