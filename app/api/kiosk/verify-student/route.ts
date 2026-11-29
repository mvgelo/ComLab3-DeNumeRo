import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/staff";
import { resolveKioskStudent } from "@/lib/kiosk-student";
export async function POST(request: Request) {
  const body = await request.json();
  try { await resolveKioskStudent(serviceClient(), { ...body, personQr: "" }); return NextResponse.json({ ok: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to verify details." }, { status: 400 }); }
}
