import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({ error: "Staff sign-in QR codes have been removed. Sign in with your email and password." }, { status: 410 });
}
