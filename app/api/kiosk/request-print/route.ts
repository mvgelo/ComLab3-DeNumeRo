import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { serviceClient } from "@/lib/staff";
import { uuidPattern } from "@/lib/pages";

// Asks the administrators for a printed copy of a student's QR. The QR itself is the proof of who is asking.
export async function POST(request: Request) {
  const { personQr } = await request.json() as { personQr?: string };
  const id = (personQr || "").trim().replace(/^STUDENT:/, "");
  if (!uuidPattern.test(id)) return fail("Scan your QR code first.");
  const { data, error } = await serviceClient().from("students")
    .update({ qr_print_requested_at: new Date().toISOString() })
    .eq("id", id).eq("role", "Student").eq("qr_registered", true)
    .select("id");
  if (error) return fail("Unable to send your request. Please try again.", 503);
  if (!data?.length) return fail("This QR code is not registered.", 404);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
