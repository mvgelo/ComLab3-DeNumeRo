import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { APPROVAL_QR_PREFIX, QR_PREFIX, attemptAllowed, hashToken, isApprovalQr, isStaffQr, startStaffSession } from "@/lib/staff-sign-in";

// Sign in by scanning a staff QR code. Two kinds are accepted:
//   * the QR staff already have (ADMIN:<code on their profile>, the printed one), and
//   * a personal QR made under My account (STAFF:<random secret>; only its hash is stored).
export async function POST(request: Request) {
  const { code } = await request.json() as { code?: string };
  if (typeof code !== "string" || (!isApprovalQr(code) && !isStaffQr(code))) return fail("That is not a staff sign-in QR code.", 400);
  const db = serviceClient();
  if (!(await attemptAllowed(db, "staff-qr", "all", 20))) return fail("Too many attempts. Wait a minute and try again.", 429);
  let staffId: string | null = null;
  if (isApprovalQr(code)) {
    const { data } = await db.from("profiles").select("id").eq("approval_code", code.slice(APPROVAL_QR_PREFIX.length).toLowerCase()).maybeSingle();
    staffId = data?.id ?? null;
  } else {
    const { data } = await db.from("staff_login_codes").select("staff_id").eq("token_hash", hashToken(code.slice(QR_PREFIX.length))).maybeSingle();
    staffId = data?.staff_id ?? null;
  }
  if (!staffId) return fail("This QR code is not valid any more. Ask for a new one.", 403);
  const { data: profile } = await db.from("profiles").select("role").eq("id", staffId).maybeSingle();
  if (profile?.role !== "Admin" && profile?.role !== "Teacher") return fail("This account does not have staff access.", 403);
  const { data: account } = await db.auth.admin.getUserById(staffId);
  if (!account.user?.email) return fail("This account has no email address.", 403);
  const problem = await startStaffSession(db, account.user.email);
  if (problem) return fail(problem, 500);
  return NextResponse.json({ ok: true, role: profile.role }, { headers: NO_STORE });
}
