import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { hashPin, isValidPin } from "@/lib/approval-pin";
import { requireStaff, serviceClient } from "@/lib/staff";
import { QR_PREFIX, attemptAllowed, hashToken, isSimplePin, loginPinInUse, newToken } from "@/lib/staff-sign-in";

// Each staff member manages their own quick sign-in: a QR (everyone) and a PIN (administrators).
export async function GET() {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { data } = await serviceClient().from("staff_login_codes").select("token_hash,pin_hash").eq("staff_id", auth.user.id).maybeSingle();
  return NextResponse.json({ role: auth.role, hasQr: Boolean(data?.token_hash), hasPin: Boolean(data?.pin_hash) }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { kind, pin } = await request.json() as { kind?: string; pin?: string };
  const db = serviceClient();
  if (kind === "qr") {
    const token = newToken();
    const { error } = await db.from("staff_login_codes").upsert({ staff_id: auth.user.id, token_hash: hashToken(token), created_at: new Date().toISOString() }, { onConflict: "staff_id" });
    if (error) return fail("Unable to create the QR code.", 400);
    const { data: profile } = await db.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle();
    return NextResponse.json({ name: profile?.full_name || "Staff", qrValue: QR_PREFIX + token }, { headers: NO_STORE });
  }
  if (kind === "pin") {
    if (auth.role !== "Admin") return fail("Only administrators can use a sign-in PIN.", 403);
    if (!isValidPin(pin)) return fail("Use exactly 6 digits.", 400);
    if (isSimplePin(pin)) return fail("Choose a PIN that is not a repeated or simple sequence.", 400);
    // A PIN on its own signs someone in, so two administrators can never share one. Checking is rate-limited so it cannot be used to find another administrator's PIN.
    if (!(await attemptAllowed(db, "staff-pin-set", auth.user.id, 10))) return fail("Too many attempts. Wait a minute and try again.", 429);
    if (await loginPinInUse(db, pin, auth.user.id)) return fail("Choose a different PIN.", 409);
    const { error } = await db.from("staff_login_codes").upsert({ staff_id: auth.user.id, pin_hash: hashPin(pin), created_at: new Date().toISOString() }, { onConflict: "staff_id" });
    if (error) return fail("Unable to save the PIN.", 400);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  return fail("Choose a QR code or a PIN.", 400);
}

export async function DELETE(request: Request) {
  const auth = await requireStaff();
  if (auth.error) return auth.error;
  const { kind } = await request.json() as { kind?: string };
  if (kind !== "qr" && kind !== "pin") return fail("Choose a QR code or a PIN.", 400);
  const { error } = await serviceClient().from("staff_login_codes").update(kind === "qr" ? { token_hash: null } : { pin_hash: null }).eq("staff_id", auth.user.id);
  return error ? fail("Unable to remove it.", 400) : NextResponse.json({ ok: true }, { headers: NO_STORE });
}
