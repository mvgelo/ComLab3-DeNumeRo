import { EXTERNAL_STUDENT, guestDetailsError } from "@/lib/guest";
import { transactionDuration } from "@/lib/transaction-timing";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { cleanText, isFacebookLink, isValidEmail, isValidName, isValidPhPhone, normalizeEmail, normalizePhone } from "@/lib/validation";
import { resolveKioskStudent } from "@/lib/kiosk-student";
import { findApproverByPin, isValidPin } from "@/lib/approval-pin";
import { deviceCode } from "@/lib/device-code";
export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  const phone = normalizePhone(body.phone), email = normalizeEmail(body.email), facebook = body.facebook?.trim();
  const guest = body.borrowerType === "guest";
  const asset = deviceCode(body.serialCode);
  if (!isValidName(body.fullName || "") || (!guest && !(body.studentNumber || body.lrn)?.trim()) || !asset || [phone, facebook, email].filter(Boolean).length < 2) return NextResponse.json({ error: "Enter a valid borrower name, device code, and at least two contact methods." }, { status: 400 });
  if (!isValidPhPhone(phone) || !isValidEmail(email) || !isFacebookLink(facebook || "")) return NextResponse.json({ error: "Enter a valid phone, email, and Facebook profile link (https://www.facebook.com/…)." }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.returnDate || "") || Number.isNaN(Date.parse(body.returnDate)) || new Date(body.returnDate).toISOString().slice(0, 10) !== body.returnDate) return NextResponse.json({ error: "Enter a valid return date." }, { status: 400 });
  const db = serviceClient();
  const loan = { asset, due: body.returnDate, phone: phone || null, email: email || null, facebook: facebook || null, duration: transactionDuration(body.durationMs) };
  if (guest) {
    const guestError = guestDetailsError(body);
    if (guestError) return NextResponse.json({error:guestError},{status:400});
    const organization = cleanText(body.organization);
    if (!organization || organization.length > 150 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.submissionKey || "")) {
      return NextResponse.json({ error: "Enter the visitor’s school or organization." }, { status: 400 });
    }
    if (!isValidPin(body.approvalPin)) return NextResponse.json({ error: "Ask an administrator to enter their six-digit approval PIN." }, { status: 403 });
    const limit = await db.rpc("consume_request_limit", { bucket: createHash("sha256").update("return-pin").digest("hex"), maximum: 20 });
    if (limit.error || limit.data !== true) return NextResponse.json({ error: "Too many PIN attempts. Wait a minute and try again." }, { status: 429 });
    const approval = await findApproverByPin(db, body.approvalPin);
    if (!approval) return NextResponse.json({ error: "That PIN was not recognised." }, { status: 403 });
    const { error } = await db.rpc("borrow_as_guest", {
      ...loan, submission: body.submissionKey, guest_name: body.fullName, organization, approval,
      guest_kind:body.visitorKind, guest_lrn:body.visitorKind === EXTERNAL_STUDENT ? body.visitorLrn : null,
    });
    if (error) return NextResponse.json({ error: "Unable to lend this device. Check its availability and the return date." }, { status: 409 });
    return NextResponse.json({ ok: true, message: "Guest borrowing recorded." });
  }
  let student;
  try { student = await resolveKioskStudent(db, body); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to verify student." }, { status: 400 }); }
  const { error } = await db.rpc("timed_borrow_device", { ...loan, person: student.id });
  if (error) return NextResponse.json({ error: "Unable to borrow this device. Check availability and the return date, then try again." }, { status: error.code === "P0001" || error.code === "23505" ? 409 : 503 });
  return NextResponse.json({ ok: true, message: "Borrowing Recorded Successfully." });
}
