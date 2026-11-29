import { deviceCode } from "@/lib/device-code";
import { returnError } from "@/lib/return-error";
import { transactionDuration } from "@/lib/transaction-timing";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { findApproverByPin, isValidPin } from "@/lib/approval-pin";
export async function POST(request: Request) {
  const { serialCode, approvalQr, approvalPin, durationMs } = await request.json() as { serialCode?: string; approvalQr?: string; approvalPin?: string; durationMs?: string };
  if (!deviceCode(serialCode)) return NextResponse.json({ error: "Scan or enter the device asset code." }, { status: 400 });
  const db = serviceClient();
  let approval: string | null = null;
  if (approvalQr) {
    if (!/^ADMIN:[0-9a-f-]{36}$/i.test(approvalQr)) return NextResponse.json({ error: "An administrator must scan their approval QR code." }, { status: 403 });
    approval = approvalQr.slice(6);
  } else if (approvalPin) {
    if (!isValidPin(approvalPin)) return NextResponse.json({ error: "Enter the 6-digit approval PIN." }, { status: 400 });
    // PIN attempts share one strict limit so the 6-digit space cannot be guessed; the approval QR still works if this is exhausted.
    const allowed = await db.rpc("consume_request_limit", { bucket: createHash("sha256").update("return-pin").digest("hex"), maximum: 20 });
    if (allowed.error || allowed.data !== true) return NextResponse.json({ error: "Too many PIN attempts. Use the approval QR or wait a minute." }, { status: 429 });
    approval = await findApproverByPin(db, approvalPin);
    if (!approval) return NextResponse.json({ error: "That PIN was not recognised." }, { status: 403 });
  } else return NextResponse.json({ error: "A staff approval QR or PIN is required." }, { status: 403 });
  const { error } = await db.rpc("timed_return_device", { asset: deviceCode(serialCode), approval, duration: transactionDuration(durationMs) });
  if (error) { const failure = returnError(error); return NextResponse.json({ error: failure.error }, { status: failure.status }); }
  return NextResponse.json({ ok: true, message: "Device Returned Successfully.", recordedAt: new Date().toISOString() });
}
