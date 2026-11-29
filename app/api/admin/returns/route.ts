import { NextResponse } from "next/server";
import { requireAdmin, serviceClient } from "@/lib/staff";
import { deviceCode } from "@/lib/device-code";
import { returnError } from "@/lib/return-error";

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { assetCode } = await request.json() as { assetCode?: string };
  const asset = deviceCode(assetCode);
  if (!asset) return NextResponse.json({ error: "Enter a valid device asset code." }, { status: 400 });
  const db = serviceClient();
  const { data } = await db.from("profiles").select("approval_code").eq("id", auth.user.id).eq("role", "Admin").single();
  if (!data?.approval_code) return NextResponse.json({ error: "Administrator approval is unavailable." }, { status: 403 });
  const { error } = await db.rpc("timed_return_device", { asset, approval: data.approval_code, duration: null });
  if (error) { const failure = returnError(error); return NextResponse.json({ error: failure.error }, { status: failure.status }); }
  return NextResponse.json({ ok: true, recordedAt: new Date().toISOString() });
}
