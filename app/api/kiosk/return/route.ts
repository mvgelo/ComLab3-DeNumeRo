import { deviceCode } from "@/lib/device-code";
import { returnError } from "@/lib/loan-errors";
import { transactionDuration } from "@/lib/transaction-timing";
import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { findApproverByPin, isValidPin } from "@/lib/approval-pin";
import { pinAttemptAllowed } from "@/lib/pin-limit";

export async function POST(request: Request) {
  const { serialCode, approvalQr, approvalPin, durationMs } = await request.json() as {
    serialCode?: string;
    approvalQr?: string;
    approvalPin?: string;
    durationMs?: string;
  };
  const asset = deviceCode(serialCode);
  if (!asset) return fail("Scan or enter the device asset code.");
  const db = serviceClient();
  let approval: string | null = null;
  if (approvalQr) {
    if (!/^ADMIN:[0-9a-f-]{36}$/i.test(approvalQr)) return fail("An administrator must scan their approval QR code.", 403);
    approval = approvalQr.slice(6);
  } else if (approvalPin) {
    if (!isValidPin(approvalPin)) return fail("Enter the 6-digit approval PIN.");
    // The approval QR keeps working if the shared PIN limit is used up.
    if (!(await pinAttemptAllowed(db))) return fail("Too many PIN attempts. Use the approval QR or wait a minute.", 429);
    approval = await findApproverByPin(db, approvalPin);
    if (!approval) return fail("That PIN was not recognised.", 403);
  } else return fail("A staff approval QR or PIN is required.", 403);
  const { error } = await db.rpc("timed_return_device", { asset, approval, duration: transactionDuration(durationMs) });
  if (error) {
    const failure = returnError(error);
    return fail(failure.error, failure.status);
  }
  return NextResponse.json({ ok: true, message: "Device Returned Successfully.", recordedAt: new Date().toISOString() });
}
