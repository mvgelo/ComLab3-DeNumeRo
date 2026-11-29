import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { data: profile, error } = await supabase.from("profiles").select("full_name,role,approval_code").eq("id", user.id).maybeSingle();
  if (error || !profile) return NextResponse.json({ error: error?.message || "Profile not found." }, { status: 404 });
  if (profile.role !== "Admin") return NextResponse.json({ error: "Only administrators have return-approval QR codes." }, { status: 403 });
  return NextResponse.json({ name: profile.full_name, qrValue: `ADMIN:${profile.approval_code}` });
}
