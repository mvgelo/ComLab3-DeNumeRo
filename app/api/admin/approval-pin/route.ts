import { NextResponse } from "next/server";
import { NO_STORE } from "@/lib/api";
import { hashPin, isValidPin, pinInUse } from "@/lib/approval-pin";
import { requireAdmin, serviceClient } from "@/lib/staff";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { data } = await auth.supabase.from("profiles").select("approval_pin_hash").eq("id", auth.user.id).maybeSingle();
  return NextResponse.json({ hasPin: Boolean(data?.approval_pin_hash) }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { pin } = await request.json() as { pin?: string };
  if (!isValidPin(pin)) return NextResponse.json({ error: "Use exactly 6 digits." }, { status: 400 });
  if (/^(\d)\1{5}$/.test(pin) || "0123456789012".includes(pin) || "9876543210987".includes(pin)) return NextResponse.json({ error: "Choose a PIN that is not a repeated or simple sequence." }, { status: 400 });
  if (await pinInUse(serviceClient(), pin, auth.user.id)) return NextResponse.json({ error: "Choose a different PIN." }, { status: 409 });
  const { error } = await auth.supabase.from("profiles").update({ approval_pin_hash: hashPin(pin) }).eq("id", auth.user.id);
  if (error) return NextResponse.json({ error: "Unable to save the PIN." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
