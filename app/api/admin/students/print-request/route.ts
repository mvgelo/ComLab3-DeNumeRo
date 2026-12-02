import { NextResponse } from "next/server";
import { fail, NO_STORE } from "@/lib/api";
import { requireAdmin, serviceClient } from "@/lib/staff";
import { uuidPattern } from "@/lib/pages";

// Clears the "printed copy requested" flag once an administrator has printed (or declined) the QR.
export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await request.json() as { id?: string };
  if (!id || !uuidPattern.test(id)) return fail("Select a student.");
  const { error } = await serviceClient().from("students")
    .update({ qr_print_requested_at: null }).eq("id", id).eq("role", "Student").eq("qr_registered", true);
  return error ? fail("Unable to update the request.", 400) : NextResponse.json({ ok: true }, { headers: NO_STORE });
}
