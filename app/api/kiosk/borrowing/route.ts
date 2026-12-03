import { EXTERNAL_STUDENT, guestDetailsError } from "@/lib/guest";
import { transactionDuration } from "@/lib/transaction-timing";
import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import {
  cleanText,
  isFacebookLink,
  isValidEmail,
  isValidName,
  isValidPhPhone,
  normalizeEmail,
  normalizePhone,
} from "@/lib/validation";
import { resolveKioskStudent } from "@/lib/kiosk-student";
import { findApproverByPin, isValidPin } from "@/lib/approval-pin";
import { pinAttemptAllowed } from "@/lib/pin-limit";
import { fail } from "@/lib/api";
import { deviceCode } from "@/lib/device-code";
import { borrowError } from "@/lib/loan-errors";
import { uuidPattern } from "@/lib/pages";
import { isIsoDay, MAX_LOAN_DAYS, phDay } from "@/lib/school";

export async function POST(request: Request) {
  const body = await request.json() as Record<string, string>;
  const phone = normalizePhone(body.phone);
  const email = normalizeEmail(body.email);
  const facebook = body.facebook?.trim();
  const guest = body.borrowerType === "guest";
  const asset = deviceCode(body.serialCode);
  if (
    !isValidName(body.fullName || "") ||
    (!guest && !(body.studentNumber || body.lrn)?.trim()) ||
    !asset ||
    [phone, facebook, email].filter(Boolean).length < 2
  ) return fail("Enter a valid borrower name, device code, and at least two contact methods.");
  if (!isValidPhPhone(phone) || !isValidEmail(email) || !isFacebookLink(facebook || ""))
    return fail("Enter a valid phone, email, and Facebook profile link (https://www.facebook.com/…).");
  const due = body.returnDate || "";
  if (!isIsoDay(due)) return fail("Enter a valid return date.");
  if (due < phDay() || due > phDay(MAX_LOAN_DAYS))
    return fail(`Choose a return date from today up to ${MAX_LOAN_DAYS} days ahead.`);

  const db = serviceClient();
  const loan = {
    asset,
    due,
    phone: phone || null,
    email: email || null,
    facebook: facebook || null,
    duration: transactionDuration(body.durationMs),
  };
  if (guest) {
    const guestError = guestDetailsError(body);
    if (guestError) return fail(guestError);
    if (!uuidPattern.test(body.submissionKey || "")) return fail("Invalid submission. Start again.");
    if (!isValidPin(body.approvalPin)) return fail("Ask an administrator to enter their six-digit approval PIN.", 403);
    if (!(await pinAttemptAllowed(db))) return fail("Too many PIN attempts. Wait a minute and try again.", 429);
    const approval = await findApproverByPin(db, body.approvalPin);
    if (!approval) return fail("That PIN was not recognised.", 403);
    const { error } = await db.rpc("borrow_as_guest", {
      ...loan,
      submission: body.submissionKey,
      guest_name: body.fullName,
      organization: cleanText(body.organization),
      approval,
      guest_kind: body.visitorKind,
      guest_lrn: body.visitorKind === EXTERNAL_STUDENT ? body.visitorLrn : null,
      guest_grade: body.visitorKind === EXTERNAL_STUDENT ? cleanText(body.visitorGrade) : null,
      guest_section: body.visitorKind === EXTERNAL_STUDENT ? cleanText(body.visitorSection) : null,
    });
    if (error) {
      const failure = borrowError(error);
      return fail(failure.error, failure.status);
    }
    return NextResponse.json({ ok: true, message: "Guest borrowing recorded." });
  }

  let student;
  try {
    student = await resolveKioskStudent(db, body);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to verify student.");
  }

  // A student who has not returned an overdue device cannot take another one.
  const overdue = await db.from("borrowing_logs")
    .select("equipment(asset_code)")
    .eq("student_id", student.id)
    .is("returned_at", null)
    .lt("due_at", phDay())
    .limit(1);
  if (overdue.error) return fail("Unable to check your existing loans. Please try again.", 503);
  if (overdue.data?.length) {
    const code = (overdue.data[0] as unknown as { equipment: { asset_code: string } | null }).equipment?.asset_code;
    return fail(
      `You still have an overdue device${code ? ` (${code})` : ""}. Return it before borrowing another.`,
      409,
    );
  }

  const { error } = await db.rpc("timed_borrow_device", { ...loan, person: student.id });
  if (error) {
    const failure = borrowError(error);
    return fail(failure.error, failure.status);
  }
  return NextResponse.json({ ok: true, message: "Borrowing Recorded Successfully." });
}
