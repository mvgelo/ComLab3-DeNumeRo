import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/staff";
import { NO_STORE } from "@/lib/api";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { data: profile, error } = await auth.supabase.from("profiles").select("full_name,approval_code").eq("id", auth.user.id).maybeSingle();
  if (error || !profile) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  return NextResponse.json({ name: profile.full_name, qrValue: `ADMIN:${profile.approval_code}` }, { headers: NO_STORE });
}

// Replaces the administrator's approval code. Any printed or photographed copy of the old QR stops working.
export async function POST() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { data, error } = await auth.supabase.from("profiles").update({ approval_code: crypto.randomUUID() }).eq("id", auth.user.id).select("full_name,approval_code").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Unable to replace the approval QR." }, { status: 400 });
  return NextResponse.json({ name: data.full_name, qrValue: `ADMIN:${data.approval_code}` }, { headers: NO_STORE });
}
