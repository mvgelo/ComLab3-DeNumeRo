import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { requireAdmin, serviceClient } from "@/lib/staff";
import { uuidPattern } from "@/lib/pages";

// Shows the QR a staff member already has (the approval code on their profile). Nothing is created or changed here.
export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuidPattern.test(id)) return fail("Staff account not found.", 404);
  const { data } = await serviceClient().from("profiles")
    .select("full_name,role,approval_code").eq("id", id).in("role", ["Admin", "Teacher"]).maybeSingle();
  if (!data?.approval_code) return fail("Staff account not found.", 404);
  return NextResponse.json({ name: data.full_name, role: data.role, qrValue: `ADMIN:${data.approval_code}` }, { headers: NO_STORE });
}
